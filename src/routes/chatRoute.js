import { Router } from "express";
import auth from "../middlewares/auth.js";
import * as chat from "../controllers/chatController.js";

const router = Router();

router.use(auth);

router.get("/", chat.getConversations);
router.post("/direct", chat.createDirect);
router.post("/group", chat.createGroup);
router.get("/:id/messages", chat.requireMember, chat.getMessages);
router.post("/:id/messages", chat.requireMember, chat.sendMessage);
router.post("/:id/members", chat.requireMember, chat.addMembers);

export default router;
