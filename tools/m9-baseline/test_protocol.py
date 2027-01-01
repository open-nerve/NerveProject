import unittest

from protocol import check_entry, decode, complete


class ProtocolTests(unittest.TestCase):
    def test_switch_is_verified_not_inferred(self):
        header = 'Bearer resource_metadata="https://measure.example.invalid/.well-known/oauth-protected-resource/api/mcp"'
        self.assertIsNone(check_entry(401, header, True))
        self.assertIsNone(check_entry(404, "", False))
        for status, challenge, enabled in [(401, "", True), (404, header, True),
                                           (401, header, False), (404, header, False)]:
            with self.assertRaises(ValueError):
                check_entry(status, challenge, enabled)

    def test_payload_and_plain_text_must_match(self):
        reply = {"content": [{"type": "text", "text": '{"status":"ok"}'}],
                 "structuredContent": {"status": "ok"}}
        self.assertEqual(decode(reply)["status"], "ok")
        reply["structuredContent"]["status"] = "private"
        with self.assertRaises(ValueError) as caught:
            decode(reply)
        self.assertNotIn("private", str(caught.exception))

    def test_require_every_sample_and_complete_probes(self):
        with self.assertRaises(ValueError):
            complete({"read": [1]}, 2)
        with self.assertRaises(ValueError):
            complete({}, 1)
        self.assertEqual(complete({"read": [1], "write": [1]}, 1), 2)
