# Bol Khata — static PWA served by nginx.
#
# No build step and no runtime dependencies: the image is nginx plus the app
# files, so it builds the same on Linux, macOS (Intel/Apple Silicon) and
# Windows. nginx:alpine is published for amd64, arm64, arm/v7 and more.
#
#   docker compose up            # recommended
#   docker build -t bol-khata . && docker run -p 3000:3000 bol-khata

FROM nginx:1.27-alpine

LABEL org.opencontainers.image.title="Bol Khata" \
      org.opencontainers.image.description="Voice-first Hinglish udhaar khata for kirana shopkeepers"

# Replace the default site (which would show the nginx welcome page).
RUN rm -f /etc/nginx/conf.d/default.conf /usr/share/nginx/html/*
COPY nginx/default.conf /etc/nginx/conf.d/bol-khata.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf

WORKDIR /usr/share/nginx/html
COPY index.html manifest.webmanifest sw.js ./
COPY app ./app
COPY lib ./lib
COPY styles ./styles
COPY icons ./icons

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || exit 1
