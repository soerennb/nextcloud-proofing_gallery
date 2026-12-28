#!/usr/bin/env node
import { specsForSuite } from './lib/e2e-suites.mjs'

console.log(specsForSuite(process.argv[2] ?? '').join('\n'))
