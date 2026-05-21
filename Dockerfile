# https://developers.home-assistant.io/docs/add-ons/configuration#add-on-dockerfile
ARG BUILD_FROM
FROM $BUILD_FROM

# Install Python
RUN \
    apk add --no-cache \
    python3

WORKDIR /data

# Copy run script and web content
COPY run.sh /
COPY www/ /www/

RUN chmod a+x /run.sh

CMD [ "/run.sh" ]