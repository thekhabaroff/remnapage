#!/bin/sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
project_dir=$(CDPATH= cd -- "$script_dir/.." && pwd)
webroot=/var/www/html
legacy_state_file=$project_dir/.placeholder-template
tree_url='https://api.github.com/repos/thekhabaroff/templates/git/trees/master?recursive=1'
raw_base='https://raw.githubusercontent.com/thekhabaroff/templates/master'

work_dir=
stage=
backup=

cleanup() {
    [ -z "$work_dir" ] || rm -rf -- "$work_dir"
    [ -z "$stage" ] || rm -rf -- "$stage"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

fail() {
    printf 'Ошибка установки сайта-заглушки: %s\n' "$1" >&2
    exit 1
}

restore_webroot() {
    [ -n "$backup" ] || return 1
    find "$backup" -mindepth 1 -maxdepth 1 -exec mv -t "$webroot/" -- {} +
}

if [ -s "$webroot/index.html" ]; then
    if grep -q '<!-- remnapage-placeholder -->' "$webroot/index.html" || [ -s "$legacy_state_file" ]; then
        printf 'Сайт-заглушка уже установлен\n'
        exit 0
    fi
fi

[ "$(id -u)" -eq 0 ] || fail 'запустите установщик от root'
command -v curl >/dev/null 2>&1 || fail 'не найдена зависимость curl'
command -v jq >/dev/null 2>&1 || fail 'не найдена зависимость jq'

mkdir -p /var/www || fail 'не удалось создать /var/www'
work_dir=$(mktemp -d /opt/remnapage-template.XXXXXX) || fail 'не удалось создать временную папку'
tree_file=$work_dir/repository-tree.json
template_root=$work_dir/site
candidate_file=$work_dir/templates.txt
remote_file_list=$work_dir/files.txt

printf 'Ищу случайный шаблон в thekhabaroff/templates...\n'
if ! curl --silent --show-error --fail --location \
    --connect-timeout 10 --max-time 60 --retry 2 --retry-delay 1 \
    -H 'Accept: application/vnd.github+json' \
    -o "$tree_file" "$tree_url"; then
    fail 'не удалось получить список шаблонов GitHub'
fi
jq -e '.tree | type == "array"' "$tree_file" >/dev/null 2>&1 || fail 'GitHub вернул некорректный список файлов'

jq -r '.tree[] | select(.type == "blob" and (.path | endswith("/index.html"))) | .path | sub("/index.html$"; "")' "$tree_file" \
    | sort -u > "$candidate_file"
template_count=$(wc -l < "$candidate_file" | tr -d '[:space:]')
[ "$template_count" -gt 0 ] || fail 'в репозитории не найдено шаблонов с index.html'

template_line=$(awk -v n="$template_count" 'BEGIN { srand(); print int(rand() * n) + 1 }')
template_path=$(awk -v line="$template_line" 'NR == line { print; exit }' "$candidate_file")
[ -n "$template_path" ] || fail 'не удалось выбрать шаблон'

jq -r --arg prefix "$template_path/" \
    '.tree[] | select(.type == "blob" and (.path | startswith($prefix))) | .path' "$tree_file" \
    > "$remote_file_list"
[ -s "$remote_file_list" ] || fail 'выбранный шаблон пуст'

mkdir -p "$template_root" || fail 'не удалось создать временную папку шаблона'
while IFS= read -r remote_path; do
    case "$remote_path" in
        "$template_path"/*) ;;
        *) fail 'GitHub вернул путь за пределами выбранного шаблона' ;;
    esac

    relative_path=$(jq -nr --arg path "$remote_path" --arg prefix "$template_path/" '$path[($prefix | length):]')
    case "$relative_path" in
        ''|/*|../*|*/../*|*/..|.|./*|*/./*)
            fail 'в репозитории найден недопустимый путь'
            ;;
    esac
    case "/$relative_path/" in
        */.*/*|*/.*)
            continue
            ;;
    esac
    [ "$relative_path" = 'README.md' ] && continue

    encoded_path=$(jq -nr --arg path "$remote_path" '$path | split("/") | map(@uri) | join("/")')
    destination_dir=$template_root/$(dirname -- "$relative_path")
    mkdir -p "$destination_dir" || fail 'не удалось создать папку файла шаблона'
    if ! curl --silent --show-error --fail --location \
        --connect-timeout 10 --max-time 120 --retry 2 --retry-delay 1 \
        -o "$template_root/$relative_path" "$raw_base/$encoded_path"; then
        fail "не удалось скачать файл шаблона: $relative_path"
    fi
done < "$remote_file_list"

[ -s "$template_root/index.html" ] || fail 'в выбранном шаблоне отсутствует index.html'
printf '\n<!-- remnapage-placeholder -->\n' >> "$template_root/index.html"
printf 'Выбран шаблон: %s\n' "$template_path"

mkdir -p "$webroot" || fail 'не удалось создать /var/www/html'
stage=$(mktemp -d /var/www/remnapage-stage.XXXXXX) || fail 'не удалось создать папку подготовки сайта'
backup=$(mktemp -d /var/www/remnapage-backup.XXXXXX) || fail 'не удалось создать папку резервной копии'
cp -a "$template_root"/. "$stage/" || fail 'не удалось подготовить файлы сайта'

if ! find "$webroot" -mindepth 1 -maxdepth 1 -exec mv -t "$backup/" -- {} +; then
    if ! restore_webroot; then
        fail "не удалось вернуть прежний webroot; файлы сохранены в $backup"
    fi
    fail 'не удалось убрать старое содержимое webroot'
fi

if ! find "$stage" -mindepth 1 -maxdepth 1 -exec mv -t "$webroot/" -- {} +; then
    find "$webroot" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} + || true
    if ! restore_webroot; then
        fail "не удалось вернуть прежний webroot; файлы сохранены в $backup"
    fi
    fail 'не удалось установить шаблон; прежний webroot восстановлен'
fi

rm -rf -- "$stage"
stage=

if [ -n "$(find "$backup" -mindepth 1 -maxdepth 1 -print -quit)" ]; then
    printf 'Прежнее содержимое webroot сохранено вне сайта: %s\n' "$backup"
else
    rmdir "$backup"
    backup=
fi

printf 'Сайт-заглушка установлен в %s\n' "$webroot"
