import "server-only";
import { z } from "zod";

export const controlCodeCookie = "__Secure-stagebook-control-code-email";
export const controlCodeEmail = z.string().trim().email().max(254);
