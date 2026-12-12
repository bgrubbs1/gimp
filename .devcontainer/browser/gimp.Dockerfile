FROM lscr.io/linuxserver/gimp:latest
COPY creative-worker /custom-services.d/creative-worker
RUN command -v python3 && chmod 755 /custom-services.d/creative-worker
