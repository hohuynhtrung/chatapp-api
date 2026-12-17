import pusher from "../config/pusher.js";

export const authorize = (req, res) => {
  const { socket_id, channel_name } = req.body ?? {};
  const ok = (data) =>
    res.json({ data: pusher.authorizeChannel(socket_id, channel_name, data) });

  if (socket_id && channel_name === `private-user-${req.userId}`) return ok();
  if (socket_id && channel_name === "presence-online")
    return ok({ user_id: String(req.userId) });
  res.status(403).json({ message: "Không có quyền nghe kênh này" });
};
