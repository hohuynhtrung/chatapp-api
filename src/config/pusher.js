import Pusher from "pusher";

export default new Pusher({
  appId: process.env.SOKETI_APP_ID,
  key: process.env.SOKETI_APP_KEY,
  secret: process.env.SOKETI_APP_SECRET,
  host: process.env.SOKETI_HOST,
  port: process.env.SOKETI_PORT,
  useTLS: false,
});
