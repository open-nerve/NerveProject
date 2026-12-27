package postgresadapter

import (
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// ListIssues orders a list by a name, or by an integer that orders as the
// key does: a cursor's key becomes one of the two here, and a row's becomes a
// cursor's again. Each kind of key has its integer once, in keyNumber, its
// inverse, in keyOfNumber, and in the statement, k_num.

// cursorParameters starts the page after c, whose key is of its order's kind.
func cursorParameters(p *gen.ListIssuesParams, c domain.ListCursor) error {
	p.HasCursor, p.CursorNull, p.CursorID = true, string(c.Key) == "null", &c.ID
	if p.CursorNull {
		return nil
	}
	if c.Order.Key() == domain.ListKeyName {
		return json.Unmarshal(c.Key, &p.CursorText)
	}
	number, err := keyNumber(c.Order.Key(), c.Key)
	p.CursorNum = &number
	return err
}

// listPosition is where the row r is in its list, the key as the statement
// ordered by it: whoever gives it out writes it in its public spelling
// (domain.EncodeListCursor).
func listPosition(r gen.ListIssuesRow, order domain.ListOrder) (domain.ListCursor, error) {
	position := domain.ListCursor{Order: order, Key: json.RawMessage("null"), ID: r.ID}
	if r.KeyNull {
		return position, nil
	}
	var key any = r.KeyText
	if order.Key() != domain.ListKeyName {
		key = keyOfNumber(order.Key(), r.KeyNum)
	}
	var err error
	position.Key, err = json.Marshal(key)
	return position, err
}

func keyNumber(kind domain.ListKeyKind, raw json.RawMessage) (int64, error) {
	switch kind {
	case domain.ListKeyMoment:
		var at time.Time
		err := json.Unmarshal(raw, &at)
		return at.UnixMicro(), err
	case domain.ListKeyDay:
		var text string
		if err := json.Unmarshal(raw, &text); err != nil {
			return 0, err
		}
		day, err := time.Parse(time.DateOnly, text)
		return day.Unix() / daySeconds, err
	case domain.ListKeyNumber:
		var value float64
		if err := json.Unmarshal(raw, &value); err != nil {
			return 0, err
		}
		return sortOrderNumericKey(value)
	default:
		var value int64
		err := json.Unmarshal(raw, &value)
		return value, err
	}
}

func keyOfNumber(kind domain.ListKeyKind, number int64) any {
	switch kind {
	case domain.ListKeyMoment:
		return time.UnixMicro(number).UTC()
	case domain.ListKeyDay:
		return time.Unix(number*daySeconds, 0).UTC().Format(time.DateOnly)
	case domain.ListKeyNumber:
		return sortOrderOfKey(number)
	default:
		return number
	}
}

const daySeconds = 24 * 60 * 60

// sortOrderNumericKey maps finite IEEE binary64 to a signed, exact ordering
// integer. Both zeros map to zero; negative magnitudes reverse their bits.
func sortOrderNumericKey(value float64) (int64, error) {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return 0, fmt.Errorf("non-finite list sort order")
	}
	bits := math.Float64bits(value)
	key := int64(bits & 0x7fffffffffffffff)
	if bits>>63 != 0 {
		key = -key
	}
	return key, nil
}

// sortOrderOfKey is the number whose key sortOrderNumericKey gives, the
// positive one of the two zeros.
func sortOrderOfKey(key int64) float64 {
	if key < 0 {
		return -math.Float64frombits(uint64(-key))
	}
	return math.Float64frombits(uint64(key))
}
