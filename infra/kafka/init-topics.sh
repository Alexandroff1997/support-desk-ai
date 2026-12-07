#!/bin/sh
set -eu

for topic in support.message.created.v1 ai.draft.ready.v1; do
  /opt/kafka/bin/kafka-topics.sh \
    --create --if-not-exists --bootstrap-server kafka:29092 \
    --topic "$topic" --partitions 1 --replication-factor 1
done
