import { Router } from "express";
import { ScoutController } from "../controllers/scout.controller";
import { requireAuth, requireRole } from "../middlewares/auth.middleware";


export function createScoutRouter(scoutController?: ScoutController): Router {
  const router = Router();
  const controller = scoutController || new ScoutController();

  // Public endpoints: Directory of clubs/academies/agencies & B2B platform stats
  router.get("/directory", (req, res) => controller.listPublicDirectory(req as any, res));
  router.get("/b2b-stats", (req, res) => controller.getB2bStats(req as any, res));

  // Public endpoint: View scout / institution profile by user ID or scout ID
  router.get("/profile/:id", (req, res) => controller.getPublicProfile(req as any, res));

  // Authenticated endpoints for scouts/agents/clubs/academies
  router.get(
    "/me",
    requireAuth,
    requireRole("scout", "curator", "admin"),
    (req, res) => controller.getMyProfile(req as any, res)
  );

  router.put(
    "/me",
    requireAuth,
    requireRole("scout", "curator", "admin"),
    (req, res) => controller.saveProfile(req as any, res)
  );

  router.post(
    "/verify-google-pay",
    requireAuth,
    requireRole("scout", "curator", "admin"),
    (req, res) => controller.verifyGooglePay(req as any, res)
  );

  return router;
}

export const scoutRouter = createScoutRouter();
