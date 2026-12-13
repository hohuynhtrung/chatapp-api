import { Router } from "express";
import auth from "../middlewares/auth.js";
import { getUserByCode } from "../controllers/userController.js";

const router = Router();
router.get("/:code", auth, getUserByCode);
export default router;
