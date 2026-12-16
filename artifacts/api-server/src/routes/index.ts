import { Router, type IRouter } from "express";
import healthRouter from "./health";
import storageRouter from "./storage";
import { createLegacyRouter } from "../legacy/router";

const router: IRouter = Router();

router.use(healthRouter);
router.use(storageRouter);
router.use(createLegacyRouter());

export default router;
