// Minimal ambient type declarations for the subset of roslibjs we use.
// Self-contained so the project compiles without relying on @types/roslib.
declare module "roslib" {
  export interface RosOptions {
    url?: string;
  }

  export class Ros {
    constructor(options?: RosOptions);
    connect(url: string): void;
    close(): void;
    on(event: "connection" | "close" | "error", cb: (e?: unknown) => void): void;
  }

  export interface TopicOptions {
    ros: Ros;
    name: string;
    messageType: string;
    throttle_rate?: number;
    queue_size?: number;
    latch?: boolean;
    reconnect_on_close?: boolean;
  }

  export class Topic<T = any> {
    constructor(options: TopicOptions);
    subscribe(cb: (msg: T) => void): void;
    unsubscribe(): void;
    publish(message: Message | T): void;
    advertise(): void;
    unadvertise(): void;
  }

  export class Message {
    constructor(values?: Record<string, unknown>);
  }

  export interface ParamOptions {
    ros: Ros;
    name: string;
  }

  export class Param {
    constructor(options: ParamOptions);
    get(cb: (value: unknown) => void): void;
    set(value: unknown, cb?: (response: unknown) => void): void;
  }

  export interface ServiceOptions {
    ros: Ros;
    name: string;
    serviceType: string;
  }

  export class ServiceRequest {
    constructor(values?: Record<string, unknown>);
  }

  export class Service<Req = any, Res = any> {
    constructor(options: ServiceOptions);
    callService(request: Req, cb: (response: Res) => void, failedCb?: (error: string) => void): void;
  }

  const ROSLIB: {
    Ros: typeof Ros;
    Topic: typeof Topic;
    Message: typeof Message;
    Param: typeof Param;
    Service: typeof Service;
    ServiceRequest: typeof ServiceRequest;
  };
  export default ROSLIB;
}
