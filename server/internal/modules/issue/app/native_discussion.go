package app

import (
	"context"
	"net/url"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

func (p *nativePlan) comment(ctx context.Context) error {
	s, u := p.step, p.u
	p.Fields = []string{"comment"}
	body := nativeText(s.Text)
	if s.Right == "D.add" {
		for _, id := range s.Mentions {
			body += `<mention-component entity_name="user_mention" entity_identifier="` + id.String() + `"></mention-component>`
		}
		in := domain.NewComment{HTML: body, AttachmentIDs: s.Attachments}
		p.files.Attachments = s.Attachments
		p.bindings = len(s.Attachments)
		if err := domain.CheckNewComment(in); err != nil {
			return err
		}
		d := u.CreateIssueComment.d
		clean := d.Sanitizer.Clean(body)
		if clean.EmptyComment() {
			return domain.RequiredComment()
		}
		mentions, targets, err := commentMentions(ctx, d.Members, p.h.issue, p.actor.UserID, clean.MentionIDs)
		if err != nil {
			return err
		}
		if len(s.Mentions) != len(mentions) || !slices.Equal(ascending(s.Mentions), mentions) {
			return invalidNative("mentions")
		}
		p.Users = append(p.Users, mentions...)
		p.facts = append(p.facts, targets)
		p.invoke = func(ctx context.Context) error { _, err := u.CreateIssueComment.Execute(ctx, s.Issue, in); return err }
		return nil
	}
	var comment domain.Comment
	d := u.UpdateIssueComment.d
	check := commentCheck(d.Comments, s.Resource, p.actor.UserID, s.Right == "D.delete", &comment)
	if err := check(ctx, p.h.issue, p.h.grant); err != nil {
		return err
	}
	p.Revision = revision(comment.UpdatedAt)
	p.ResourceAt = comment.CreatedAt.UTC().Format(time.RFC3339Nano)
	p.facts = append(p.facts, comment.ActorID, comment.HTML)
	if s.Right == "D.delete" {
		p.files.Comment = s.Resource
		p.invoke = func(ctx context.Context) error { return u.DeleteIssueComment.Execute(ctx, s.Resource) }
		return nil
	}
	if s.Revision != p.Revision {
		return invalidNative("revision")
	}
	if err := domain.CheckCommentHTML(body); err != nil {
		return err
	}
	clean, stored := d.Sanitizer.Clean(body), d.Sanitizer.Clean(comment.HTML)
	if clean.EmptyComment() {
		return domain.RequiredComment()
	}
	if len(stored.ImageIDs) > 0 {
		return invalidNative("text")
	}
	p.Changed = clean.HTML != stored.HTML
	p.invoke = func(ctx context.Context) error {
		_, err := u.UpdateIssueComment.Execute(ctx, s.Resource, body)
		return err
	}
	return nil
}

func (p *nativePlan) personal(ctx context.Context) error {
	s, u := p.step, p.u
	if s.Right == "D.subscribe" || s.Right == "D.unsubscribe" {
		subscribed, err := u.UpdateIssue.d.Update.d.Answers.issues.IsSubscribed(ctx, s.Issue, p.actor.UserID)
		if err != nil {
			return err
		}
		add := s.Right == "D.subscribe"
		p.Fields = []string{"subscribed"}
		p.Changed = add != subscribed
		p.invoke = func(ctx context.Context) error {
			if add {
				return u.SubscribeIssue.Execute(ctx, s.Issue)
			}
			return u.UnsubscribeIssue.Execute(ctx, s.Issue)
		}
		return nil
	}
	emoji, err := domain.ParsePickerReaction(s.Reaction)
	if err != nil {
		return err
	}
	add := s.Right == "D.react"
	key := ReactionKey{ResourceID: s.Issue, ActorID: p.actor.UserID, Reaction: emoji}
	p.Fields = []string{"reaction"}
	var found bool
	if s.Resource != uuid.Nil() {
		var comment domain.Comment
		if err := commentTargetCheck(u.UpdateIssueComment.d.Comments, s.Resource, &comment)(ctx, p.h.issue, p.h.grant); err != nil {
			return err
		}
		key.ResourceID = s.Resource
		p.ResourceAt = comment.CreatedAt.UTC().Format(time.RFC3339Nano)
		_, found, err = u.AddCommentReaction.d.Reactions.CommentReaction(ctx, key)
		p.invoke = func(ctx context.Context) error {
			if add {
				_, err := u.AddCommentReaction.Execute(ctx, s.Resource, emoji)
				return err
			}
			return u.RemoveCommentReaction.Execute(ctx, s.Resource, emoji)
		}
	} else {
		_, found, err = u.AddIssueReaction.d.Reactions.IssueReaction(ctx, key)
		p.invoke = func(ctx context.Context) error {
			if add {
				_, err := u.AddIssueReaction.Execute(ctx, s.Issue, emoji)
				return err
			}
			return u.RemoveIssueReaction.Execute(ctx, s.Issue, emoji)
		}
	}
	if err != nil {
		return err
	}
	if add && found {
		return domain.ErrReactionExists
	}
	if !add && !found {
		return domain.ErrReactionNotFound
	}
	return nil
}

func (p *nativePlan) link(ctx context.Context) error {
	s, u := p.step, p.u
	p.Fields = []string{"link"}
	var current domain.Link
	if s.Right != "W.link" {
		if err := linkTargetCheck(u.UpdateIssueLink.d.Links, s.Resource, &current)(ctx, p.h.issue, p.h.grant); err != nil {
			return err
		}
		p.facts = append(p.facts, current.URL, current.UpdatedAt)
		p.ResourceAt = current.CreatedAt.UTC().Format(time.RFC3339Nano)
		if u, err := url.Parse(current.URL); err == nil {
			p.ResourceHost = u.Hostname()
		}
		if s.Right == "W.delete_link" {
			p.invoke = func(ctx context.Context) error { return u.DeleteIssueLink.Execute(ctx, s.Resource) }
			return nil
		}
	}
	link, err := domain.CheckNewLink(domain.NewLink{URL: s.URL})
	if err != nil {
		return err
	}
	p.Changed = current.URL != link.URL
	if p.Changed {
		exists, err := u.CreateIssueLink.d.Links.LinkURLExists(ctx, s.Issue, current.ID, link.URL)
		if err != nil {
			return err
		}
		if exists {
			return domain.ErrLinkExists
		}
	}
	p.invoke = func(ctx context.Context) error {
		if s.Right == "W.link" {
			_, err := u.CreateIssueLink.Execute(ctx, s.Issue, link)
			return err
		}
		_, err := u.UpdateIssueLink.Execute(ctx, s.Resource, domain.LinkPatch{URL: &link.URL})
		return err
	}
	return nil
}
