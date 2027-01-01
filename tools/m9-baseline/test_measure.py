import unittest
from unittest.mock import Mock

from measure import Client, isolated_env, sample, stats, verify_trials


class Metrics(unittest.TestCase):
    def test_nearest_rank(self):
        self.assertEqual(stats([i for i in range(20, 0, -1)]), {"p50": 10, "p95": 19})

    def test_isolated(self):
        env = isolated_env(12345, "random", "/tmp/scratch")
        self.assertEqual(env["NERVE_DATABASE__URL"], "postgres://nerve:random@127.0.0.1:12345/nerve?sslmode=disable")
        self.assertEqual(env["NERVE_SERVER__ADDR"], "127.0.0.1:0")
        self.assertEqual(env["NERVE_ENV"], "prod")
        self.assertEqual(env["TZ"], "UTC")
        self.assertEqual(env["NERVE_SERVER__ADDR_FILE"], "/tmp/scratch/addr")

    def test_probe_join(self):
        # Same HTTP request may borrow two different connections.
        result = sample(2.0, [(6, 1130), (4, 1200)])
        self.assertEqual(result, {"ms": 2.0, "acquires": 2, "round_trips": 10, "acquire_us": 2.33})
        with self.assertRaises(ValueError):
            sample(2.0, [])

    def test_incomplete_trials(self):
        series = {key: {"first": 1, "second": 2}
                  for key in ("read", "page1", "page2", "patch", "comment")}
        self.assertEqual(verify_trials(series, 2), 10)
        series["patch"].pop("second")
        with self.assertRaises(ValueError):
            verify_trials(series, 2)
        del series["patch"]
        with self.assertRaises(ValueError):
            verify_trials(series, 2)

    def test_failed_request_omits_credentials_and_payload(self):
        client = Client(0)
        client.http = Mock()
        client.headers["Authorization"] = "Bearer secret"
        response = client.http.getresponse.return_value
        response.status = 401
        response.read.return_value = b"secret"
        with self.assertRaises(RuntimeError) as result:
            client.request("/trial?q=secret", {"password": "secret"}, "POST")
        self.assertEqual(str(result.exception), "POST /trial: expected HTTP 200, got 401")
