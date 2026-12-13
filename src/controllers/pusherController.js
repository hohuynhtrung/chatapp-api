import pusher from "../config/pusher.js";

export const authorize = (req, res) => {
  const { socket_id, channel_name } = req.body ?? {};
  if (!socket_id || channel_name !== `private-user-${req.userId}`) {
    return res.status(403).json({ message: "Không có quyền nghe kênh này" });
  }
  res.json(pusher.authorizeChannel(socket_id, channel_name));
};
