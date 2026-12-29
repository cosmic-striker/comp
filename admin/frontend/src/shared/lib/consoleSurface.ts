export const CONSOLE_SURFACE =
  process.env.NEXT_PUBLIC_CONSOLE_SURFACE === "platform-admin"
    ? "platform-admin"
    : "organizer";

export const IS_PLATFORM_ADMIN_SURFACE = CONSOLE_SURFACE === "platform-admin";
