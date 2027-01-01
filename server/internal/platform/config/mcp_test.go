package config

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
)

func TestMCPDeployment(t *testing.T) {
	c := validConfig()
	c.MCP.Enabled = true
	for _, v := range []string{"", "http://service.example", "http://127.0.0.1:3000", "https://user@service.example", "https://service.example/", "https://service.example#", "https://*.example", "https://service.example:0", "https://service.example?x=1", "https://127.0.0.1:100000"} {
		c.MCP.PublicURL = v
		if err := c.validate(); err == nil || !strings.Contains(err.Error(), "mcp.public_url") {
			t.Errorf("accepted invalid issuer %s", v)
		}
	}
	c.MCP.AllowLoopback = true
	c.Env = EnvDev
	c.MCP.PublicURL = "http://127.0.0.1:3030"
	if err := c.validate(); err != nil {
		t.Fatal(err)
	}
	c.Env = EnvProd
	if err := c.validate(); err == nil || !strings.Contains(err.Error(), "mcp.allow_loopback") {
		t.Fatal("production loopback accepted")
	}
	c.Env = EnvDev
	c.MCP.PublicURL = "https://nerve.example"
	c.MCP.DCRRedirectURIs = []string{"https://agent.example/callback"}
	c.MCP.ClientsFile = "/fake/private/registrations"
	c.MCP.TrustedOrigins = []string{"https://agent.example"}
	if err := c.validate(); err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	slog.New(slog.NewJSONHandler(&buf, nil)).Info("settings", "config", c)
	if strings.Contains(buf.String(), "agent.example") || strings.Contains(buf.String(), "registrations") {
		t.Fatal("logged private MCP configuration")
	}
}
