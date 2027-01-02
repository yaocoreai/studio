import './server-terminal.mjs'
import {Interface} from 'node:readline/promises'
Interface.prototype.question=async label=>label.includes('Type TRUST')?'TRUST':label.includes('1 Trust')?'1':process.env.FIXTURE_RESPONSE||'Fictional Vault 2026'
