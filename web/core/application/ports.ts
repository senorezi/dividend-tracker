// What the use cases need from the outside world besides their own ports. infrastructure/ implements these.

export interface Clock {
  now(): Date;
}
