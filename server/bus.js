// Carries messages between servers. Every message is handled on this server
// straight away, then sent to the others through Redis if there is one.
// So with one server Redis isn't needed, and if Redis goes down the fans
// connected to the server that bowls still get every ball.
import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';

const CHANNEL = 'krikbuzz:events';

export async function createBus(redisUrl) {
  const me = randomUUID();
  const handlers = [];
  const deliver = (message) => handlers.forEach((handler) => handler(message));

  let publisher = null;
  let subscriber = null;
  if (redisUrl) {
    publisher = createClient({ url: redisUrl });
    subscriber = publisher.duplicate();
    for (const client of [publisher, subscriber]) {
      client.on('error', (error) => console.error('[redis]', error.message));
      await client.connect();
    }
    await subscriber.subscribe(CHANNEL, (raw) => {
      const { from, message } = JSON.parse(raw);
      if (from !== me) deliver(message); // our own messages were handled already
    });
  }

  return {
    redis: publisher,
    onMessage: (handler) => handlers.push(handler),
    publish(message) {
      deliver(message);
      publisher
        ?.publish(CHANNEL, JSON.stringify({ from: me, message }))
        .catch((error) => console.error('[redis] publish failed:', error.message));
    },
    async close() {
      await subscriber?.close();
      await publisher?.close();
    },
  };
}
