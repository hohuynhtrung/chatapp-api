import { Router } from "express";
import authRoute from "./authRoute.js";
import userRoute from "./userRoute.js";
import chatRoute from "./chatRoute.js";
import pusherRoute from "./pusherRoute.js";
import chatbotRoute from "./chatbotRoute.js";

const router = Router();

router.use("/auth", authRoute);
router.use("/users", userRoute);
router.use("/conversations", chatRoute);
router.use("/pusher", pusherRoute);
router.use("/chatbot", chatbotRoute);

export default router;
