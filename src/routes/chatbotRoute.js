import { Router } from "express";
import auth from "../middlewares/auth.js";
import * as bot from "../controllers/chatbotController.js";

const router = Router();

router.use(auth);

router.get("/chats", bot.listChats);
router.post("/chats", bot.createChat);
router.get("/chats/:id/messages", bot.requireChat, bot.getMessages);
router.post("/chats/:id/messages", bot.requireChat, bot.sendMessage);

export default router;
