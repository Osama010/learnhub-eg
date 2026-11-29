/* Composition root: المكان الوحيد اللي بيركّب التنفيذ الفعلي (Firebase) على الـ use cases.
   الشاشات (controllers/views) بتستورد useCases من هنا ومبتعرفش Firebase. */
import { createUseCases } from "../application/usecases.js";
import { firebaseRepositories } from "../infrastructure/firebase/repositories.js";
import { bindData } from "./data.js";
import { infraData } from "./infra-data.js";
import { sha256Hex, pinHashV2, newSaltHex, tempPassword6 } from "../infrastructure/crypto.js";

export const useCases = createUseCases({ ...firebaseRepositories(), hashPin: sha256Hex, hashPinV2: pinHashV2, newSalt: newSaltHex, tempPass: tempPassword6,
  // ADMIN_EMAIL ثابت عام من config/firebase-config.js
  baseAdminEmail: typeof ADMIN_EMAIL === "string" ? ADMIN_EMAIL : "",
});

bindData(infraData);
