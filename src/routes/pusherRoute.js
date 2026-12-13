import { Router } from "express";
import auth from "../middlewares/auth.js";
import { authorize } from "../controllers/pusherController.js";

const router = Router();
router.post("/auth", auth, authorize);
export default router;
