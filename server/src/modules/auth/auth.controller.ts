import type { Request, Response } from "express";
import { env } from "../../config/env";
import { authService } from "./auth.service";
import { bootstrapSchema, credentialsSchema } from "./auth.schemas";
import { changePasswordSchema, resetPasswordSchema, userCreateSchema, userUpdateSchema } from "./auth.schemas";
import { parseId } from "../../utils/parse-id";
import { activityContext } from "../journal/activity.service";
import { getSessionToken } from "./auth.middleware";

function setSessionCookie(response: Response, token: string) {
  response.cookie(authService.cookieName, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: authService.cookieMaxAge,
    path: "/api",
  });
}

export const authController = {
  async bootstrapStatus(_request: Request, response: Response) {
    response.json({ data: await authService.bootstrapStatus() });
  },

  async bootstrap(request: Request, response: Response) {
    const input = bootstrapSchema.parse(request.body);
    const result = await authService.bootstrap(input, request.ip);
    setSessionCookie(response, result.token);
    response.status(201).json({ data: result.user });
  },

  async login(request: Request, response: Response) {
    const input = credentialsSchema.parse(request.body);
    const result = await authService.login(input, request.ip);
    setSessionCookie(response, result.token);
    response.json({ data: result.user });
  },

  async createUser(request: Request, response: Response) {
    const input = userCreateSchema.parse(request.body);
    response.status(201).json({ data: await authService.createUser(input, activityContext(request)) });
  },

  async listUsers(_request: Request, response: Response) {
    response.json({ data: await authService.listUsers() });
  },

  async updateUser(request: Request<{ id: string }>, response: Response) {
    const input = userUpdateSchema.parse(request.body);
    response.json({ data: await authService.updateUser(parseId(request.params.id), input, activityContext(request)) });
  },

  async resetPassword(request: Request<{ id: string }>, response: Response) {
    const input = resetPasswordSchema.parse(request.body);
    await authService.resetPassword(parseId(request.params.id), input.password, activityContext(request));
    response.status(204).end();
  },

  async changePassword(request: Request, response: Response) {
    const input = changePasswordSchema.parse(request.body);
    const user = request.authUser;
    if (!user) return response.status(401).end();
    const token = await authService.changePassword(Number(user.id), input, activityContext(request));
    setSessionCookie(response, token);
    response.status(204).end();
  },

  async me(request: Request, response: Response) {
    response.json({ data: request.authUser ?? null });
  },

  async logout(request: Request, response: Response) {
    const context = request.authUser
      ? { actor: request.authUser, ipAddress: request.ip }
      : undefined;
    try {
      await authService.logout(context, getSessionToken(request));
    } finally {
      response.clearCookie(authService.cookieName, { path: "/api" });
    }
    response.status(204).end();
  },
};
