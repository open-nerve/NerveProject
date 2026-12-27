package domain

import (
	"strconv"
	"strings"
)

// The variation selector 16, as reactions have their code points, in
// decimal: after a character that has a text look and an emoji look, it asks
// for the emoji's. The same emoji is written with it and without.
const emojiSelector = 65039

// The characters with both looks, from Unicode's
// emoji-variation-sequences.txt: textEmoji look like text without the
// selector, plainEmoji like an emoji all the same.
const (
	textEmoji = "#*0123456789©®‼⁉™ℹ↔↕↖↗↘↙↩↪⌨⏏⏭⏮⏯⏱⏲⏸⏹⏺Ⓜ▪▫▶◀◻◼☀☁☂☃☄☎☑☘☝☠☢☣☦☪☮☯☸" +
		"☹☺♀♂♟♠♣♥♦♨♻♾⚒⚔⚕⚖⚗⚙⚛⚜⚠⚧⚰⚱⛈⛏⛑⛓⛩⛰⛱⛴⛷⛸⛹✂✈✉✌✍✏✒✔✖✝✡✳✴❄❇❣❤➡⤴⤵⬅⬆⬇〰〽" +
		"㊗㊙🅰🅱🅾🅿🈂🈷🌡🌤🌥🌦🌧🌨🌩🌪🌫🌬🌶🍽🎖🎗🎙🎚🎛🎞🎟🏋🏌🏍🏎🏔🏕🏖🏗🏘🏙🏚🏛🏜🏝🏞🏟🏳🏵🏷🐿👁📽🕉🕊🕯🕰🕳🕴🕵🕶🕷🕸🕹" +
		"🖇🖊🖋🖌🖍🖐🖥🖨🖱🖲🖼🗂🗃🗄🗑🗒🗓🗜🗝🗞🗡🗣🗨🗯🗳🗺🛋🛍🛎🛏🛠🛡🛢🛣🛤🛥🛩🛰🛳"
	plainEmoji = "⌚⌛⏩⏪⏫⏬⏰⏳◽◾☔☕♈♉♊♋♌♍♎♏♐♑♒♓♿⚓⚡⚪⚫⚽⚾⛄⛅⛎⛔⛪⛲⛳⛵⛺⛽✅✊✋✨❌❎❓❔❕❗➕➖➗➰➿⬛⬜⭐⭕" +
		"🀄🈚🈯🌍🌎🌏🌕🌜🍸🎓🎧🎬🎭🎮🏂🏄🏆🏊🏠🏭🐈🐕🐟🐦👂👆👇👈👉👍👎👓👪👽💣💰💳💻💿📋📚📟📤📥📦📪📫📬📭📷📹📺📻🔈🔍🔒🔓🕐🕑🕒" +
		"🕓🕔🕕🕖🕗🕘🕙🕚🕛🕜🕝🕞🕟🕠🕡🕢🕣🕤🕥🕦🕧😐🚇🚍🚑🚔🚘🚭🚲🚹🚺🚼"
)

// reactionCode is the one way that nerve writes the emoji of code, decimal
// code points joined by hyphens: as the web's picker does (emojibase's
// fully-qualified emoji). An emoji of one character has the selector if it
// has both looks. In one of several, a character has it if it would look
// like text without, unless a skin tone follows, which makes it an emoji by
// itself. A code that is no emoji's is only rid of selectors.
func reactionCode(code string) string {
	var points []int
	for part := range strings.SplitSeq(code, "-") {
		if point, _ := strconv.Atoi(part); point != emojiSelector {
			points = append(points, point)
		}
	}
	var written []string
	for i, point := range points {
		written = append(written, strconv.Itoa(point))
		alone, toned := len(points) == 1, i+1 < len(points) && isSkinTone(points[i+1])
		if strings.ContainsRune(textEmoji, rune(point)) && !toned || alone && strings.ContainsRune(plainEmoji, rune(point)) {
			written = append(written, strconv.Itoa(emojiSelector))
		}
	}
	return strings.Join(written, "-")
}

// isSkinTone reports whether point is one of the five skin tone modifiers,
// U+1F3FB to U+1F3FF.
func isSkinTone(point int) bool { return point >= 0x1F3FB && point <= 0x1F3FF }
