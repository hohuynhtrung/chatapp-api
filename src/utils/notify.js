import pusher from "../config/pusher.js";

// members: mảng đối tượng có userId
export default async function notify(members, event, data) {
  if (!members.length) return;
  try {
    await pusher.trigger(
      members.map((m) => `private-user-${m.userId}`),
      event,
      data,
    );
  } catch (err) {
    console.error("Soketi:", err.message);
  }
}
