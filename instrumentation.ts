import type { Instrumentation } from "next";
import { requestErrorEvent } from "./app/observability";

export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  // Never emit the error message, stack, request, headers or query string.
  console.error(JSON.stringify(requestErrorEvent(context.routePath, context.routeType,
    (error as Error & { digest?: string }).digest)));
};
