# https://developers.home-assistant.io/docs/add-ons/configuration#add-on-dockerfile
ARG BUILD_FROM
FROM $BUILD_FROM

# Install Node.js 20 (LTS) + npm + jq
RUN apk add --no-cache nodejs~=20 npm jq || \
    apk add --no-cache nodejs npm jq

WORKDIR /app

# Install Node dependencies
COPY server/package.json ./
RUN npm install --omit=dev

# Copy server code and frontend
COPY server/ ./server/
COPY public/ ./public/

# Copy run script
COPY run.sh /run.sh
RUN chmod a+x /run.sh

CMD [ "/run.sh" ]