# moon.shelfwood.co: the static Moon map in public/, served by nginx. Coolify builds this from the repo root on
# push to main and fronts it with TLS. The site is built locally (bun tools/build-map.ts needs the @Moon PBOs,
# which are not in the repo) and committed. No HEALTHCHECK: Coolify does its own probing (see the jig repo).
FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY public/ /usr/share/nginx/html/
EXPOSE 80
