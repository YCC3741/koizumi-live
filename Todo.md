## [Task: koizumi-live-001] Publish the live status page for koizumi_000

- [x] Confirm the channel and the meaning of elapsed time with the owner.
- [x] Verify the public stream fields and calculate expected Free plan usage.
- [x] Verify the Workers plan for the target account before publishing.
- [x] Implement the one-minute check and retain the last start time in D1.
- [x] Build a responsive Traditional Chinese page and link to the correct channel.
- [x] Test live, offline, empty, stale and unavailable states.
- [x] Check desktop, tablet and mobile layouts and keyboard access.
- [x] Review the files and push to the private YCC3741/koizumi-live repository.
- [x] Publish on workers.dev and verify scheduled updates and the public page.

## [Task: koizumi-live-002] Remove the status footer on all screen sizes

- [x] Remove the manual refresh control and update text while retaining automatic polling.
- [x] Check the responsive layouts and verify the published revision.

## [Task: koizumi-live-003] Recover missing or stale status on demand

- [x] Keep the existing schedule and check IVR on demand for empty or expired observations.
- [x] Coordinate simultaneous visitors through D1 and limit additional attempts to one per minute.
- [x] Verify timing boundaries, concurrent requests, upstream failures and schedule recovery.
- [x] Push the revision, deploy it and verify the public status and schedule.

## [Task: koizumi-live-004] Hand over the public repository and withdraw the original deployment

- [x] Remove the original Worker, public route and schedule and release the account subdomain.
- [x] Remove deployment-specific identifiers and automate D1 setup in the recipient's account.
- [x] Document deployment and optional custom domain setup for a collaborator.
- [x] Test the migration and Worker locally and publish the handover to the public repository.
