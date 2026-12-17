import { Router } from "express";
import auth from "../middlewares/auth.js";
import { uploadAvatar } from "../middlewares/upload.js";
import {
  getUserByCode,
  updateProfile,
  changePassword,
  updateAvatar,
} from "../controllers/userController.js";

const router = Router();

router.patch("/me", auth, updateProfile);
router.patch("/me/password", auth, changePassword);
router.post("/me/avatar", auth, uploadAvatar, updateAvatar);
router.get("/:code", auth, getUserByCode);

export default router;
