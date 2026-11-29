# Debug production errors

Start with `pnpm sentry:issues`. It lists unresolved Tornika issues, their event counts
and last-seen times, and accepted usage across the EU organization for the current
UTC calendar month. Add a search as one quoted argument, for example
`pnpm sentry:issues 'is:unresolved ref:VA45DZCG'`.

The EU API uses the personal `SENTRY_API_TOKEN` from the repository's untracked
`.env.local`. The separate `SENTRY_AUTH_TOKEN` is used by deploys for release artifacts.
Keep shell tracing off and use sanitized excerpts when sharing incident details.

## From an issue to the cause

From the repository root, load the environment and list issues. Use the numeric `id`
from the command output in API paths.

```sh
set -a
. ./.env.local
set +a
sentry_api=https://de.sentry.io/api/0/organizations/mohamed-abdellahi
sentry_auth="Authorization: Bearer ${SENTRY_API_TOKEN}"

curl -fsS -G -H "$sentry_auth" "$sentry_api/issues/" \
  --data-urlencode 'project=tornika' --data-urlencode 'query=is:unresolved' \
  --data-urlencode 'sort=date' \
  | jq '.[] | {id, shortId, title, count, lastSeen, permalink}'

issue_id=123456
curl -fsS -H "$sentry_auth" "$sentry_api/issues/$issue_id/events/latest/" \
  | jq '{eventID, dateCreated, release, user, tags, contexts, entries}'
```

Read the application's frames in the exception entry, then follow the breadcrumbs
through screen changes, game messages, sockets and voice. The `runtime` tag identifies
the browser, Worker or Durable Object. Search `ref:` with the displayed reference from
an error screen. The `replayId` tag links to the masked session recording when sampled.

```sh
curl -fsS -H "$sentry_auth" "$sentry_api/issues/$issue_id/events/latest/" \
  | jq -r '.tags[] | select(.key == "replayId") | .value' \
  | sed 's|^|https://mohamed-abdellahi.sentry.io/replays/|'
```

## Find a player's event

For “voice failed yesterday,” get the account ID, the time window and, when available,
the release SHA. Search by the `voice.event` family and `user.id` together. The issue
list narrows the candidates, and the Explore query returns each matching event. Times
in this example are UTC. Select the time window for the player's report.

```sh
user_id=replace-with-account-id
release=replace-with-git-sha
from=2026-11-28T00:00:00Z
to=2026-11-29T00:00:00Z

curl -fsS -G -H "$sentry_auth" "$sentry_api/issues/" \
  --data-urlencode 'project=tornika' --data-urlencode 'environment=production' \
  --data-urlencode "start=$from" --data-urlencode "end=$to" \
  --data-urlencode "query=user.id:$user_id voice.event:voice.* release:$release" \
  | jq '.[] | {id, title, count, lastSeen}'

curl -fsS -G -H "$sentry_auth" "$sentry_api/events/" \
  --data-urlencode 'project=tornika' --data-urlencode 'environment=production' \
  --data-urlencode 'dataset=errors' --data-urlencode 'sort=-timestamp' \
  --data-urlencode 'field=id' --data-urlencode 'field=issue' \
  --data-urlencode 'field=timestamp' --data-urlencode 'field=voice.event' \
  --data-urlencode "start=$from" --data-urlencode "end=$to" \
  --data-urlencode "query=user.id:$user_id voice.event:voice.* release:$release" | jq '.data'
```

Add `pwa:standalone` for an installed-app report or `ref:<reference>` for a screenshot.
Search a known voice failure with its complete value, such as
`voice.event:voice.client.iceFailed`. Once you know the numeric issue ID and event ID,
replace `latest` in the event URL with that event ID.

## Close the issue

Reproduce the problem with the affected environment and release. After the fix has
merged and the production smoke test has passed, resolve the issue. A later occurrence
will trigger the regression alert.

```sh
curl -fsS -X PUT -H "$sentry_auth" -H 'Content-Type: application/json' \
  -d '{"status":"resolved"}' "$sentry_api/issues/$issue_id/" \
  | jq '{id, shortId, status}'
```

If error volume trends above the free allowance, find the highest-count issue with
`sort=freq` on the issues endpoint. Fix its cause or extend the filter for confirmed
external noise. Workers Logs and `/api/telemetry` remain available when Sentry drops
events at its allowance.
