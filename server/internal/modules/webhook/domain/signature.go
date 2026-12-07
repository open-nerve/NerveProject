package domain

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"time"
)

// Sign is a delivery's X-Nerve-Signature, t=<unix seconds>,v1=<hex> (M8
// design 3.4, M8 P2c spec §2.5): v1 is the lower-case hex HMAC-SHA256 keyed
// with the whole secret's ASCII bytes, its nrv_whs_ prefix too, the string
// the admin copied, never decoded, over "<t>.<body>", body the bytes sent.
// t is the runtime clock's moment of the attempt, which signs anew (R17).
// A new scheme would follow in the same header: t=…,v1=…,v2=….
func Sign(secret string, t time.Time, body []byte) string {
	seconds := strconv.FormatInt(t.Unix(), 10)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(seconds + "."))
	mac.Write(body)
	return "t=" + seconds + ",v1=" + hex.EncodeToString(mac.Sum(nil))
}
