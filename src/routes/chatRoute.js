import { Router } from "express";
import auth from "../middlewares/auth.js";
import { uploadFile } from "../middlewares/upload.js";
import * as chat from "../controllers/chatController.js";

const router = Router();

router.use(auth);

router.get("/", chat.getConversations);
router.post("/direct", chat.createDirect);
router.post("/group", chat.createGroup);

router.use("/:id", chat.requireMember);
router.get("/:id/messages", chat.getMessages);
router.post("/:id/messages", uploadFile, chat.sendMessage);
router.patch("/:id/messages/:messageId", chat.editMessage);
router.delete("/:id/messages/:messageId", chat.deleteMessage);
router.post("/:id/read", chat.markRead);
router.post("/:id/typing", chat.sendTyping);
router.patch("/:id", chat.requireOwner, chat.renameGroup);
router.post("/:id/members", chat.requireOwner, chat.addMembers);
router.delete("/:id/members/:userId", chat.removeMember);

export default router;
