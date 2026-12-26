#!/usr/bin/env node
// {text: {audio, symbols, frames}} -> {text: {audio, mouth}}, for record-lines.py
import { readFileSync } from "node:fs";
import { mouthShapes } from "../engine.mjs";

const FRAME_SECONDS = 256 / 24000;
const round = (x) => Math.round(x * 100) / 100;
const lines = JSON.parse(readFileSync(0, "utf8"));
console.log(JSON.stringify(Object.fromEntries(Object.entries(lines).map(([text, { audio, symbols, frames }]) =>
  [text, { audio, mouth: mouthShapes(symbols, frames, FRAME_SECONDS).map(([t, shape, open]) => [round(t), shape, round(open)]) }]))));
