# https://developers.home-assistant.io/docs/add-ons/configuration#add-on-dockerfile
ARG BUILD_FROM
FROM $BUILD_FROM

# Install required packages
RUN \
    apk add --no-cache \
    python3 \
    jq

WORKDIR /data

# Copy run script and web content
COPY run.sh /
COPY www/ /www/

# Ensure config.js is never baked into the image — it is generated at runtime by run.sh
RUN rm -f /www/config.js

RUN chmod a+x /run.sh

CMD [ "/run.sh" ]