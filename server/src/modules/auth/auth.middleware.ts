import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../errors/app-error";
import { authService } from "./auth.service";

export function getSessionToken(request: Request): string | undefined {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return undefined;
  const cookie = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${authService.cookieName}=`));
  if (!cookie) return undefined;
  try {
    return decodeURIComponent(cookie.slice(authService.cookieName.length + 1));
  } catch {
    return undefined;
  }
}

export async function attachAuthUser(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  try {
    request.authUser = await authService.currentOrNull(getSessionToken(request)) ?? undefined;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  if (!request.authUser) {
    next(new AppError(401, "AUTHENTICATION_REQUIRED", "Connectez-vous pour accéder à cette page."));
    return;
  }
  next();
}

export function requireRole(role: "administrateur" | "gestionnaire") {
  return (request: Request, _response: Response, next: NextFunction) => {
    if (!request.authUser) {
      next(new AppError(401, "AUTHENTICATION_REQUIRED", "Connectez-vous pour effectuer cette action."));
      return;
    }
    if (request.authUser.role !== role) {
      next(new AppError(403, "INSUFFICIENT_ROLE", "Cette action est réservée à un administrateur."));
      return;
    }
    next();
  };
}
