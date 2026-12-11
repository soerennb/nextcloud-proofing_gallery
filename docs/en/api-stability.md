# API stability and deprecation

From version 1.0, Proofing Gallery follows [semantic versioning](https://semver.org/)
for the interfaces listed on this page. A breaking change to one of them
requires a new major version or a new API version, announced by the
deprecation rules below. Everything else is internal and may change in any
release.

## Stable interfaces

| Interface | What is covered | Reference |
| --- | --- | --- |
| Photo booth kiosk API v1 | `/ocs/v2.php/apps/proofing_gallery/api/v1/kiosk/…`: paths, methods, authentication, request fields, response fields below `ocs.data`, status codes, `schemaVersion`, and the replay rules for `eventId` and `photoId` | [Photo booth integration](kiosk-integration.md), [OpenAPI](../api/kiosk-v1.yaml) |
| Agent API v1 | `/ocs/v2.php/apps/proofing_gallery/api/v1/agent/…`: paths, methods, response fields below `ocs.data`, status codes, the idempotency request ID, and the expected-revision check for state changes | [Administrator guide](admin-guide.md#agent-and-automation-api) |
| Live Push upload | `PUT /apps/proofing_gallery/live-push/upload?filename=…` with `Authorization: Bearer <token>`, the raw request body, and the status codes 201, 401, 422, 423 with `Retry-After`, and 429 from Nextcloud's rate limit | [Administrator guide](admin-guide.md#live-push) |
| Client links | Public gallery links (`/s/<token>`), their `?photo=<fileId>` and `?kioskPhoto=<photoId>` forms, and custom-domain gallery URLs keep opening the same gallery or photo while the link is valid; printed QR codes depend on this | [User guide](user-guide.md) |
| Flow | The gallery entity, its change event, and the operations `archive`, `restore`, `complete`, `publish` and `revoke`, so that saved Flow rules keep working | [Administrator guide](admin-guide.md#nextcloud-ecosystem-integrations) |
| Credentials | Live Push tokens, kiosk app passwords and existing public links stay valid across updates unless their owner rotates or revokes them | — |

## Internal interfaces

The following are not part of the contract and may change in any release:

- every other route below `/apps/proofing_gallery/`, including the JSON
  endpoints of the Studio and of public galleries (`/apps/proofing_gallery/public/…`),
- the Files integration routes `/ocs/v2.php/apps/proofing_gallery/api/v1/files/…`,
  which only the app's own Files actions call,
- PHP classes, services and events, the database schema, background jobs, Files
  metadata keys, HTML structure, CSS classes and translation strings,
- the human-readable `message` texts of error responses; status codes and
  machine-readable `code` values are stable where they are documented,
- the experimental Context Agent module under `integrations/context_agent/`,
- export files such as CSV, filename lists and contact sheets: new columns
  may be added, and existing columns keep their meaning but carry no stronger
  guarantee.

## Compatible changes

Minor and patch releases may extend stable interfaces. Clients must tolerate:

- new endpoints, new optional request fields, and new response fields,
- new values in fields that are documented as open lists, such as
  capabilities,
- new machine-readable error `code` values for new refusal reasons; handle an
  unknown code by its HTTP status,
- additional HTTP headers and a different order of JSON object members,
- refusals that come from Nextcloud or administrator policy, such as a required
  share password, a maximum expiration date or a disabled feature.

Ignore response fields you do not know instead of rejecting the response.

## Breaking changes

These changes are breaking and happen only in a new major version or a new API
version (`v2` alongside `v1`):

- removing or renaming an endpoint, parameter or response field,
- changing the type or meaning of a field, or making an optional field required,
- returning a different status code for a documented situation,
- changing replay or idempotency rules,
- requiring new authentication or invalidating existing credentials,
- changing the format of client links or removing a Flow operation.

Security fixes are the exception: a release of any kind may reject input or
requests that were previously accepted if accepting them was unsafe. The
changelog names such a change under its own security note.

Supported Nextcloud and PHP versions follow the Nextcloud release lifecycle.
Dropping a release that Nextcloud no longer maintains is not a breaking change
of this app.

## Deprecation

1. A deprecated interface stays available and is marked in this
   documentation and in the changelog, together with its replacement and the
   earliest version that may remove it.
2. Deprecated HTTP endpoints send a `Deprecation` header and, once a removal
   date is set, a `Sunset` header.
3. Removal happens only in a later major version and no earlier than six months
   after the first release that announced the deprecation.
4. A new API version runs alongside the previous one for at least the same six
   months.

Releases before 1.0 make no such promise; their changelog lists breaking
changes as upgrade notes.
