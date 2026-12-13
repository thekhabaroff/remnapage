#!/bin/sh
set -eu

project_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$project_dir"

tmp_env=
tmp_nginx=
tmp_install=
stty_state=
cleanup() {
    if [ -n "$stty_state" ]; then
        stty "$stty_state" 2>/dev/null || true
    fi
    [ -z "$tmp_env" ] || rm -f "$tmp_env"
    [ -z "$tmp_nginx" ] || rm -f "$tmp_nginx"
    [ -z "$tmp_install" ] || rm -rf -- "$tmp_install"
}
trap cleanup 0
trap 'exit 130' INT
trap 'exit 143' TERM

fail() {
    printf 'Ошибка: %s\n' "$1" >&2
    exit 1
}

install_project() {
    install_dir=${REMNAPAGE_INSTALL_DIR:-/opt/remnapage}
    archive_url=${REMNAPAGE_ARCHIVE_URL:-https://github.com/thekhabaroff/remnapage/archive/refs/heads/master.tar.gz}

    case "$install_dir" in
        /*) ;;
        *) fail 'путь установки должен быть абсолютным' ;;
    esac
    [ ! -e "$install_dir" ] && [ ! -L "$install_dir" ] || fail "каталог уже существует: $install_dir; существующая установка не изменена"
    command -v curl >/dev/null 2>&1 || fail 'не найден curl'
    command -v tar >/dev/null 2>&1 || fail 'не найден tar'

    parent=$(dirname -- "$install_dir")
    mkdir -p "$parent" || fail "не удалось создать $parent"
    tmp_install=$(mktemp -d "$parent/.remnapage-install.XXXXXX") || fail 'не удалось создать временную папку'
    mkdir "$tmp_install/site" || fail 'не удалось подготовить папку проекта'

    printf 'Скачиваю рабочие файлы Remnapage...\n'
    curl --silent --show-error --fail --location --connect-timeout 10 --max-time 120 \
        --retry 2 --retry-delay 1 -o "$tmp_install/source.tar.gz" "$archive_url" || fail 'не удалось скачать архив'
    tar -tzf "$tmp_install/source.tar.gz" > "$tmp_install/files.txt" || fail 'не удалось прочитать архив'
    archive_root=$(sed -n '1{s@/.*@@;p;}' "$tmp_install/files.txt")
    case "$archive_root" in
        ''|.|..|*[!A-Za-z0-9._-]*) fail 'некорректная структура архива' ;;
    esac

    tar -xzf "$tmp_install/source.tar.gz" -C "$tmp_install/site" --strip-components=1 \
        "$archive_root/start.sh" "$archive_root/compose.yaml" "$archive_root/api.cjs" \
        "$archive_root/nginx/nginx.conf" "$archive_root/nginx/acme.sh" \
        "$archive_root/web/placeholder.sh" "$archive_root/web/assets" || fail 'не удалось извлечь рабочие файлы'

    for path in start.sh compose.yaml api.cjs nginx/nginx.conf nginx/acme.sh web/placeholder.sh web/assets/boot.js web/assets/theme.js web/assets/theme.css web/assets/flags; do
        [ -e "$tmp_install/site/$path" ] || fail "в архиве отсутствует $path"
    done
    chmod +x "$tmp_install/site/start.sh" "$tmp_install/site/nginx/acme.sh"

    # mkdir атомарно резервирует целевой каталог при одновременных установках.
    mkdir -- "$install_dir" || fail "не удалось создать $install_dir; существующая установка не изменена"
    cp -R "$tmp_install/site/." "$install_dir/" || fail "не удалось скопировать файлы; проверьте неполную установку в $install_dir"
    chmod +x "$install_dir/start.sh" "$install_dir/nginx/acme.sh"
    printf 'Рабочие файлы установлены в %s\n' "$install_dir"
    project_dir=$install_dir
}

prompt_required() {
    printf '%s: ' "$1" >&2
    IFS= read -r REPLY || fail 'не удалось прочитать значение'
    [ -n "$REPLY" ] || fail 'значение обязательно'
}

prompt_default() {
    label=$1
    default=$2
    printf '%s [%s]: ' "$label" "$default" >&2
    IFS= read -r REPLY || fail 'не удалось прочитать значение'
    REPLY=${REPLY:-$default}
}

prompt_token() {
    [ -t 0 ] || fail 'для ввода API-токена запустите скрипт из терминала'
    if [ "$has_existing_config" -eq 1 ]; then
        printf 'API-токен Remnawave (ввод скрыт; Enter оставит прежний токен): ' >&2
    else
        printf 'API-токен Remnawave (ввод скрыт, обязателен): ' >&2
    fi
    stty_state=$(stty -g)
    stty -echo
    if ! IFS= read -r REPLY; then
        stty "$stty_state" 2>/dev/null || true
        stty_state=
        printf '\n' >&2
        fail 'не удалось прочитать API-токен'
    fi
    stty "$stty_state"
    stty_state=
    printf '\n' >&2
    if [ -n "$REPLY" ]; then
        api_token=$REPLY
    elif [ "$has_existing_config" -eq 1 ]; then
        api_token=$existing_api_token
    else
        fail 'API-токен обязателен'
    fi
    validate_token "$api_token"
}

validate_domain() {
    case "$1" in
        ''|.*|*.|*[!A-Za-z0-9.-]*) fail 'домен должен содержать только буквы, цифры, дефисы и точки' ;;
        *.*) ;;
        *) fail 'укажите полное доменное имя' ;;
    esac
}

validate_project_name() {
    case "$1" in
        ''|[!a-z0-9]*|*[!a-z0-9_-]*) fail 'имя Compose-проекта должно начинаться со строчной буквы или цифры и содержать только строчные буквы, цифры, дефисы и подчёркивания' ;;
    esac
}

validate_port() {
    case "$1" in
        ''|*[!0-9]*) fail 'APP_PORT должен быть числом от 1 до 65535' ;;
    esac
    [ "$1" -ge 1 ] && [ "$1" -le 65535 ] || fail 'APP_PORT должен быть числом от 1 до 65535'
}

validate_bind_ip() {
    printf '%s\n' "$1" | awk -F. '
        NF != 4 { exit 1 }
        {
            for (i = 1; i <= 4; i++) {
                if ($i !~ /^[0-9]+$/ || length($i) > 3 || ($i + 0) > 255) exit 1
            }
        }
    ' || fail 'EDGE_BIND_IP должен быть корректным IPv4-адресом'
}

validate_panel_url() {
    case "$1" in
        https://*) ;;
        *) fail 'REMNAWAVE_PANEL_URL должен начинаться с https://' ;;
    esac
    case "$1" in
        *'$'*|*'#'*|*'"'*|*"'"*|*' '*) fail 'REMNAWAVE_PANEL_URL содержит неподдерживаемые символы' ;;
    esac
    authority=${1#https://}
    authority=${authority%%/*}
    authority=${authority%%\?*}
    case "$authority" in
        ''|:*|*@*) fail 'REMNAWAVE_PANEL_URL должен содержать имя хоста без учётных данных' ;;
    esac
}

validate_token() {
    case "$1" in
        ''|*[!A-Za-z0-9._~:+/=-]*) fail 'API-токен содержит неподдерживаемые символы' ;;
    esac
}

validate_prefix() {
    case "$1" in
        *[!A-Za-z0-9_-]*) fail 'CUSTOM_SUB_PREFIX может содержать только буквы, цифры, дефисы и подчёркивания' ;;
    esac
}

write_env() {
    umask 077
    tmp_env=$(mktemp "$project_dir/.env.XXXXXX")
    cat > "$tmp_env" <<EOF
COMPOSE_PROJECT_NAME=$compose_project_name
SUB_PUBLIC_DOMAIN=$domain
EDGE_BIND_IP=$bind_ip
APP_PORT=$app_port
REMNAWAVE_PANEL_URL=$panel_url
REMNAWAVE_API_TOKEN=$api_token
TRUST_PROXY=$trust_proxy
CUSTOM_SUB_PREFIX=$custom_sub_prefix
EOF
    mv -f "$tmp_env" .env
    tmp_env=
}

sync_nginx_config() {
    tmp_nginx=$(mktemp "$project_dir/nginx/.nginx.conf.XXXXXX")
    sed -E \
        -e "s/(server_name )[A-Za-z0-9.-]+;/\1$domain;/" \
        -e "s/(subscription-page:)[0-9]+;/\1$app_port;/" \
        nginx/nginx.conf > "$tmp_nginx"

    server_name_count=$(grep -F -c "server_name $domain;" "$tmp_nginx" || true)
    upstream_count=$(grep -F -c "subscription-page:$app_port;" "$tmp_nginx" || true)
    [ "$server_name_count" -eq 1 ] || fail 'не удалось обновить server_name в nginx/nginx.conf'
    [ "$upstream_count" -eq 1 ] || fail 'не удалось обновить порт subscription-page в nginx/nginx.conf'

    chmod 644 "$tmp_nginx"
    if cmp -s "$tmp_nginx" nginx/nginx.conf; then
        rm -f "$tmp_nginx"
    else
        mv -f "$tmp_nginx" nginx/nginx.conf
    fi
    tmp_nginx=
}

read_env_value() {
    sed -n "s/^$1=//p" .env | sed -n '1p'
}

configure=0
case "${1:-}" in
    '') ;;
    --configure) configure=1 ;;
    *) fail 'использование: ./start.sh [--configure]' ;;
esac

if [ ! -f "$project_dir/compose.yaml" ]; then
    install_project
    cd "$project_dir"
fi

if [ -e .env ]; then
    chmod 600 .env
fi

existing_compose_project_name=
existing_domain=
existing_bind_ip=
existing_app_port=
existing_panel_url=
existing_api_token=
existing_trust_proxy=
existing_custom_sub_prefix=
has_existing_config=0
if [ -s .env ]; then
    existing_compose_project_name=$(read_env_value COMPOSE_PROJECT_NAME)
    existing_domain=$(read_env_value SUB_PUBLIC_DOMAIN)
    existing_bind_ip=$(read_env_value EDGE_BIND_IP)
    existing_app_port=$(read_env_value APP_PORT)
    existing_panel_url=$(read_env_value REMNAWAVE_PANEL_URL)
    existing_api_token=$(read_env_value REMNAWAVE_API_TOKEN)
    existing_trust_proxy=$(read_env_value TRUST_PROXY)
    existing_custom_sub_prefix=$(read_env_value CUSTOM_SUB_PREFIX)
    if [ -n "$existing_api_token" ] &&
        [ "$existing_api_token" != 'replace_with_remnawave_api_token' ]; then
        has_existing_config=1
    fi
fi

if [ "$has_existing_config" -eq 0 ]; then
    configure=1
fi

if [ "$configure" -eq 1 ]; then
    [ -t 0 ] || fail 'первый запуск и --configure требуют интерактивный терминал'

    if [ "$has_existing_config" -eq 1 ]; then
        prompt_default 'Уникальное имя Compose-проекта' "$existing_compose_project_name"
    else
        prompt_required 'Уникальное имя Compose-проекта (отличающееся для каждой страницы на одном Docker-хосте)'
    fi
    compose_project_name=$REPLY
    validate_project_name "$compose_project_name"

    if [ "$has_existing_config" -eq 1 ]; then
        prompt_default 'Публичный домен страницы' "$existing_domain"
    else
        prompt_required 'Публичный домен страницы'
    fi
    domain=$REPLY
    validate_domain "$domain"

    bind_ip_default=${existing_bind_ip:-0.0.0.0}
    prompt_default 'IPv4 для публикации порта 443' "$bind_ip_default"
    bind_ip=$REPLY
    validate_bind_ip "$bind_ip"

    app_port_default=${existing_app_port:-3010}
    prompt_default 'Внутренний порт страницы' "$app_port_default"
    app_port=$REPLY
    validate_port "$app_port"

    if [ "$has_existing_config" -eq 1 ]; then
        prompt_default 'HTTPS URL панели Remnawave' "$existing_panel_url"
    else
        prompt_required 'HTTPS URL панели Remnawave'
    fi
    panel_url=$REPLY
    validate_panel_url "$panel_url"

    prompt_token

    trust_proxy_default=${existing_trust_proxy:-1}
    prompt_default 'TRUST_PROXY' "$trust_proxy_default"
    trust_proxy=$REPLY

    custom_sub_prefix_default=${existing_custom_sub_prefix:-}
    prompt_default 'Префикс подписки (можно оставить пустым)' "$custom_sub_prefix_default"
    custom_sub_prefix=$REPLY
    validate_prefix "$custom_sub_prefix"

    write_env
else
    compose_project_name=$existing_compose_project_name
    domain=$existing_domain
    bind_ip=$existing_bind_ip
    app_port=$existing_app_port
    panel_url=$existing_panel_url
    api_token=$existing_api_token
    trust_proxy=$existing_trust_proxy
    custom_sub_prefix=$existing_custom_sub_prefix

    validate_project_name "$compose_project_name"
    validate_domain "$domain"
    validate_bind_ip "$bind_ip"
    validate_port "$app_port"
    validate_panel_url "$panel_url"
    validate_prefix "$custom_sub_prefix"
fi

if [ "$(id -u)" -eq 0 ]; then
    sh "$project_dir/web/placeholder.sh"
elif command -v sudo >/dev/null 2>&1; then
    sudo sh "$project_dir/web/placeholder.sh"
else
    fail 'для установки сайта-заглушки нужен root или sudo'
fi

sync_nginx_config
unset COMPOSE_PROJECT_NAME SUB_PUBLIC_DOMAIN EDGE_BIND_IP APP_PORT
unset REMNAWAVE_PANEL_URL REMNAWAVE_API_TOKEN TRUST_PROXY CUSTOM_SUB_PREFIX
docker compose --env-file "$project_dir/.env" -f "$project_dir/compose.yaml" up -d
