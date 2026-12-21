import type { ActivityActor } from "../modules/journal/activity.service";

declare global {
  namespace Express {
    interface Request {
      authUser?: ActivityActor;
    }
  }
}

export {};
