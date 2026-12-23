import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inappropriateName} from './name-policy.mjs'
test('blocks explicit abuse and simple disguises',()=>{
  for(const s of ['f_u_c_k_you','FUCK-OFF-22','xB1tchx','white_power','n4z1','kill.your.self','Ｆｕｃｋ','n1gg3r'])
    assert.equal(inappropriateName(s),true,s)
})
test('ordinary names and partial matches are allowed',()=>{
  for(const s of ['Scunthorpe','EssexExplorer','Dickinson','hellraiser','Sussex','Classical','night_owl','yuyh','BassHunter','Middlesex','Cassandra'])
    assert.equal(inappropriateName(s),false,s)
})
