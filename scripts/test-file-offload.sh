#!/usr/bin/env bash
# Checks the optional hand-over of originals to nginx against the running development stack.

set -Eeuo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
app=/var/www/html/custom_apps/proofing_gallery
key=proofing_gallery.file_offload
image="${NGINX_IMAGE:-nginx:1.29-alpine}"
work="$(mktemp -d)"
proxy=""
gallery=""
compose() { docker compose --file "${repo_dir}/compose.yaml" "$@"; }
in_app() { compose exec -T --user www-data nextcloud "$@"; }
fail() { echo "File offload: $*" >&2; exit 1; }

previous="$(in_app php occ config:system:get "${key}" || true)"
cleanup() {
	if [[ -n "${previous}" ]]; then in_app php occ config:system:set "${key}" --value="${previous}" >/dev/null || true
	else in_app php occ config:system:delete "${key}" >/dev/null || true; fi
	[[ -z "${gallery}" ]] || in_app php "${app}/tests/smoke/FileOffloadFixture.php" remove "${gallery}" || true
	[[ -z "${proxy}" ]] || docker rm --force "${proxy}" >/dev/null || true
	rm -rf "${work}"
}
trap cleanup EXIT

read -r gallery token file_id size checksum < <(in_app php "${app}/tests/smoke/FileOffloadFixture.php" seed)
container="$(compose ps --quiet nextcloud)"
network="$(docker inspect --format '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}' "${container}" | cut -d' ' -f1)"
proxy="$(docker run --detach --network "${network}" --publish 127.0.0.1::80 --volumes-from "${container}:ro" \
	--volume "${repo_dir}/tests/smoke/file-offload-nginx.conf:/etc/nginx/conf.d/default.conf:ro" --user root "${image}")"
# The data directory is private to www-data (33); nginx needs the same group or user, as in a real installation.
docker exec "${proxy}" sed -i 's/^user .*/user root;/' /etc/nginx/nginx.conf
docker exec "${proxy}" nginx -s reload 2>/dev/null
port="$(docker port "${proxy}" 80/tcp | head -n1 | sed 's/.*://')"
origin="http://127.0.0.1:${port}"
url="${origin}/index.php/apps/proofing_gallery/public/${token}/media/${file_id}/download"
for _ in $(seq 1 30); do curl --silent --output /dev/null "${origin}/status.php" && break; sleep 1; done

fetch() { curl --silent --show-error --dump-header "${work}/headers" --output "${work}/body" --write-out '%{http_code}' "$@"; }
header() { tr -d '\r' < "${work}/headers" | sed -n "s/^$1: //Ip"; }
verify_full() {
	[[ "$(stat --format=%s "${work}/body")" == "${size}" ]] || fail "$1 returned $(stat --format=%s "${work}/body") of ${size} bytes"
	[[ "$(sha256sum "${work}/body" | cut -d' ' -f1)" == "${checksum}" ]] || fail "$1 returned different bytes"
	[[ "$(header content-disposition)" == *"filename*=UTF-8''Gr%C3%B6%C3%9Fe%20100%25%20%231.jpg" ]] || fail "$1 lost the file name"
	[[ "$(header cache-control)" == *no-store* ]] || fail "$1 lost the cache policy"
}

in_app php occ config:system:delete "${key}" >/dev/null || true
[[ "$(fetch "${url}")" == 200 ]] || fail 'PHP streaming failed'
[[ -z "$(header x-offloaded)" ]] || fail 'offload is active without the setting'
verify_full 'PHP streaming'

in_app php occ config:system:set "${key}" --value=x-accel-redirect >/dev/null
[[ "$(fetch "${url}")" == 200 ]] || fail 'offloaded download failed'
[[ "$(header x-offloaded)" == 1 ]] || fail 'nginx did not send the file'
[[ -z "$(header x-accel-redirect)" ]] || fail 'the internal path reached the client'
verify_full 'Offload'
[[ "$(fetch --header 'Range: bytes=1048570-1048589' "${url}")" == 206 ]] || fail 'byte range failed'
[[ "$(stat --format=%s "${work}/body")" == 20 && "$(header content-range)" == "bytes 1048570-1048589/${size}" ]] || fail 'byte range is wrong'
[[ "$(fetch --head "${url}")" == 200 && "$(header content-length)" == "${size}" ]] || fail 'HEAD is wrong'
[[ "$(fetch "${origin}/proofing-gallery-data/admin/files/")" == 404 ]] || fail 'the internal location is public'
# Access checks still run in PHP.
[[ "$(fetch "${url/${token}/invalid-token}")" =~ ^40[34]$ && -z "$(header x-offloaded)" ]] || fail 'an unknown link reached the file'
echo 'File offload: PHP streaming, nginx hand-over, ranges, HEAD and access checks verified.'
