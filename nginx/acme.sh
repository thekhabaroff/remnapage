#!/bin/sh
set -eu

state_dir=/var/cache/nginx/acme
mkdir -p "$state_dir"
chown -R nginx:nginx "$state_dir"
chmod 700 "$state_dir"
