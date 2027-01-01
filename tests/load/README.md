# Manual preview and capacity tests

Run these tests only on a disposable local Nextcloud. No scheduled job is
configured. The scripts create public links, so use public test images only.

## First render and cache hit

Use Node from the repository, k6 and a running local development stack.
Set `NEXTCLOUD_URL` to its loopback URL and `LOAD_ADMIN_PASSWORD` to the
test admin password in the environment. From the repository root run

```sh
node tests/load/cold-preview.mjs /path/to/test-photo.jpg
```

The runner uploads a separate cover plus eight copies of the JPEG, publishes
a temporary watermarked gallery and sends k6 two sequential requests per
file. Publishing pre-renders the cover, so the cover is excluded. Four
files test the 900 px grid and four test the 2400 px lightbox. Set
`LOAD_COUNT` to an even value from 2 to 40 to vary the sample size.
The script deletes the gallery and the DAV folder on exit. Normal Nextcloud
trash retention still applies.

Read the timestamped result in `tests/load/out/cold-preview.json` after a
successful run. Each pair must return an image with the derivative cache
headers `miss` then `hit`. If background warming reaches the sample first,
the check fails. Use a fresh isolated stack without competing warm jobs
and repeat. A miss refers to the gallery derivative cache. The test does
not flush OS or Nextcloud caches.

On 2026-12-30 the development stack (Nextcloud 35, Apache, MariaDB and Redis)
used [Mountains-1948151.jpg on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Mountains-1948151.jpg)
(CC0, 6000 × 4000, 2,989,738 bytes). All 16 checks passed.

| Requested size | Median first render | Median cache hit |
| --- | ---: | ---: |
| 900 px | 1,547 ms | 33 ms |
| 2400 px | 2,528 ms | 40 ms |

These are single-client observations for one image, with four pairs per size.
Use the scenarios below to measure concurrent visitors.

## Concurrent visitors

The dedicated capacity stack uses `tests/load/compose.yaml` and port 8090.
Use `php tests/load/generate-photos.php /path/to/empty-directory 300` with
GD installed to generate synthetic 24 MP JPEGs. Import them into the test
instance, publish a gallery and set `TOKEN` in your environment to its test
share token. Start with a low load.

```sh
GUESTS=2 tests/load/capacity.sh guests local-guests
RATES=1,2 STEP=20s tests/load/capacity.sh steps local-steps
```

The first scenario models browsing and the second applies fixed request
rates. JSON summaries and container statistics go to `tests/load/out/`.
Keep the logs private as request errors can contain share URLs.
