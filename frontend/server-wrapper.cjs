const net = require("node:net");

const originalListen = net.Server.prototype.listen;

net.Server.prototype.listen = function listenWithBacklog(...args) {
  if (args.length > 0 && args[0] !== null && typeof args[0] === "object") {
    if (args[0].backlog === undefined) {
      args[0] = { ...args[0], backlog: 4096 };
    }
  } else if (typeof args[0] === "number") {
    const callback = typeof args[args.length - 1] === "function" ? args.pop() : undefined;
    const host = typeof args[1] === "string" ? args[1] : "0.0.0.0";
    args = [args[0], host, 4096];
    if (callback) args.push(callback);
  }
  return originalListen.apply(this, args);
};

process.env.KEEP_ALIVE_TIMEOUT ||= "65000";

require("./server.js");
