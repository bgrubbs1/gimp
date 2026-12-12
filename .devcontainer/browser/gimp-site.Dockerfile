FROM ghcr.io/linuxserver/gimp@sha256:eccab2910e5d282210be33b1ae16cd9f0634cb14aa4762ec54469e1f64e4af58
USER root
ENV PYTHONDONTWRITEBYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
COPY tools/upstream/gimp/ /opt/creative/upstream/
COPY tools/site_mcp/ /opt/creative/
RUN python3 -m venv /opt/creative/venv \
    && /opt/creative/venv/bin/pip install --no-cache-dir --require-hashes -r /opt/creative/gimp-requirements.txt \
    && /opt/creative/venv/bin/pip install --no-cache-dir --no-deps --no-build-isolation /opt/creative/upstream \
    && /opt/creative/venv/bin/pip freeze > /opt/creative/runtime-freeze.txt
RUN curl --fail --location --retry 2 \
      https://download.gimp.org/gimp/v3.2/linux/GIMP-3.2.8-x86_64.AppImage -o /tmp/gimp.AppImage \
    && echo '8b43dc23e58a1b66ace9dd6d4d5f7e8532f3398e6109f95a1ec0b6ad036aa250  /tmp/gimp.AppImage' | sha256sum -c - \
    && chmod 755 /tmp/gimp.AppImage \
    && cd /opt && /tmp/gimp.AppImage --appimage-extract >/dev/null \
    && mv /opt/squashfs-root /opt/gimp-3.2.8 && rm /tmp/gimp.AppImage \
    && chmod -R a+rX /opt/gimp-3.2.8
COPY .devcontainer/browser/gimp-launch /usr/local/bin/gimp
RUN chmod 755 /usr/local/bin/gimp \
    && ln -sf /usr/local/bin/gimp /usr/local/bin/gimp-3.0 \
    && ln -sf /usr/local/bin/gimp /usr/local/bin/gimp-console-3.0 \
    && s6-setuidgid abc /usr/local/bin/gimp --version | grep '3.2.8'
ENV GIMP3_DIRECTORY=/config/creative/gimp-3.2
COPY .devcontainer/browser/site-mcp-service /etc/s6-overlay/s6-rc.d/svc-creative-mcp/run
COPY .devcontainer/browser/site-ipc-init /etc/s6-overlay/s6-rc.d/init-creative-ipc/run
RUN chmod 755 /etc/s6-overlay/s6-rc.d/svc-creative-mcp/run /etc/s6-overlay/s6-rc.d/init-creative-ipc/run \
    && printf 'longrun\n' > /etc/s6-overlay/s6-rc.d/svc-creative-mcp/type \
    && printf 'oneshot\n' > /etc/s6-overlay/s6-rc.d/init-creative-ipc/type \
    && printf '/etc/s6-overlay/s6-rc.d/init-creative-ipc/run\n' > /etc/s6-overlay/s6-rc.d/init-creative-ipc/up \
    && mkdir -p /etc/s6-overlay/s6-rc.d/svc-creative-mcp/dependencies.d \
                /etc/s6-overlay/s6-rc.d/init-creative-ipc/dependencies.d \
    && touch /etc/s6-overlay/s6-rc.d/init-creative-ipc/dependencies.d/init-services \
             /etc/s6-overlay/s6-rc.d/svc-creative-mcp/dependencies.d/init-creative-ipc \
    && if [ -d /etc/s6-overlay/user-bundles.d/user/contents.d ]; then \
         touch /etc/s6-overlay/user-bundles.d/user/contents.d/svc-creative-mcp; \
       else mkdir -p /etc/s6-overlay/s6-rc.d/user/contents.d \
         && touch /etc/s6-overlay/s6-rc.d/user/contents.d/svc-creative-mcp; fi

RUN mkdir -p /etc/s6-overlay/s6-rc.d/svc-selkies/dependencies.d \
    && touch /etc/s6-overlay/s6-rc.d/svc-selkies/dependencies.d/init-creative-ipc

COPY web-ui/ /opt/creative/web-ui/
RUN python3 /opt/creative/web-ui/install.py
ENV SELKIES_WEB_ROOT=/usr/share/selkies/web
