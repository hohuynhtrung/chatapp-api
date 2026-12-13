import { Router } from "express";
import auth from "../middlewares/auth.js";
import { register, login, getMe } from "../controllers/authController.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", auth, getMe);

export default router;
