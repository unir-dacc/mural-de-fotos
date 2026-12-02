FROM fedora:44
RUN dnf -y install blender ffmpeg-free nodejs npm python3 && dnf clean all
WORKDIR /opt/graphics
RUN npm install --ignore-scripts --no-audit --no-fund --no-package-lock meshoptimizer@0.22.0
COPY scripts/graphics/ ./scripts/
ENV ALSOFT_DRIVERS=null
ENTRYPOINT ["python3", "/opt/graphics/scripts/generate-assets.py"]
