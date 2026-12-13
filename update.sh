#!/usr/bin/env bash
# Lấy khớp lệnh phiên gần nhất, commit và push để GitHub Pages đăng lại.
set -euo pipefail
cd "$(dirname "$0")"
PY="${VNSTOCK_PYTHON:-/Users/tungnm09/Documents/Holetex/Code Projects/finreader/.venv/bin/python}"
"$PY" collector/collect.py
git add docs/data
if git diff --cached --quiet; then
  echo "Không có dữ liệu mới."
  exit 0
fi
git commit -q -m "data: cập nhật khớp lệnh $(date +%d/%m/%Y)"
git push -q
echo "Đã đẩy dữ liệu mới."
