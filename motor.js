/* Motor de validação e correção de EFD ICMS/IPI e EFD-Contribuições.
   Roda no navegador (Web Worker) e no Node. Nada é enviado para fora.
   As regras de leiaute ficam em regras.json; as regras de conteúdo ficam aqui. */
(function (root) {
'use strict';

/* Catálogo: g = grupo, t = título, e = explicação, c = o que a correção faz (vazio = só aponta),
   d = correção ligada por padrão (true, false, ou 'icms'/'contrib'), s = gravidade quando fica pendente */
const REGRAS = {
  CODIF:   {g:'Arquivo', t:'Arquivo fora do padrão ISO-8859-1', e:'O validador lê o arquivo em ISO-8859-1 (ANSI). Em UTF-8 os acentos saem trocados e podem estourar o tamanho dos campos.', c:'Grava o arquivo em ISO-8859-1.', d:true, s:'erro', fixo:1},
  ASSIN:   {g:'Arquivo', t:'Assinatura digital depois do 9999', e:'Depois de alterar o arquivo, a assinatura antiga deixa de valer.', c:'Remove a assinatura. Assine de novo no validador.', d:true, s:'erro', fixo:1},
  LINHA:   {g:'Arquivo', t:'Linha quebrada, em branco ou sem a barra', e:'Cada registro ocupa uma linha, que começa e termina com a barra vertical.', c:'Junta linhas partidas, tira linhas vazias e completa as barras.', d:true, s:'erro', fixo:1},
  TEXTO:   {g:'Arquivo', t:'Acento corrompido no texto', e:'O caractere original se perdeu quando o arquivo foi gerado ou convertido.', c:'Refaz os acentos das palavras reconhecidas.', d:true, s:'aviso'},
  ESPACO:  {g:'Arquivo', t:'Espaço sobrando ou caractere de controle', e:'O guia pede campos sem espaços no começo e no fim e sem caracteres de controle.', c:'Remove os espaços e os caracteres.', d:true, s:'erro'},

  REGINV:  {g:'Estrutura', t:'Registro que não existe no leiaute', e:'O código do registro não faz parte do leiaute desta escrituração.', c:'', s:'erro'},
  CAMPOS:  {g:'Estrutura', t:'Quantidade de campos diferente do leiaute', e:'O registro tem campos a mais ou a menos que o leiaute do período.', c:'Tira campos vazios do final ou completa campos opcionais que faltam.', d:true, s:'erro'},
  ORDEM:   {g:'Estrutura', t:'Registro fora da hierarquia', e:'O registro foi gerado longe do registro pai ou fora da sequência do leiaute.', c:'Move o registro para o lugar certo, junto do registro pai.', d:true, s:'erro'},
  ORFAO:   {g:'Estrutura', t:'Registro sem o registro pai', e:'O registro depende de outro que não está no arquivo.', c:'', s:'erro'},
  UNICO:   {g:'Estrutura', t:'Registro repetido onde só cabe um', e:'O leiaute permite uma única ocorrência.', c:'', s:'erro'},
  BLOCO:   {g:'Estrutura', t:'Abertura ou encerramento de bloco', e:'Cada bloco precisa de abertura e encerramento, e o indicador de movimento tem de refletir o conteúdo.', c:'Cria o que falta e acerta o indicador de movimento.', d:true, s:'erro'},
  TOTAL:   {g:'Estrutura', t:'Totalizadores de linhas', e:'Os registros x990, 9900, 9990 e 9999 precisam bater com as linhas do arquivo.', c:'Recalcula todos os totalizadores.', d:true, s:'erro'},
  FALTA:   {g:'Estrutura', t:'Registro obrigatório ausente', e:'O leiaute exige este registro.', c:'', s:'erro'},
  VERSAO:  {g:'Estrutura', t:'Versão do leiaute não confere com o período', e:'O campo COD_VER é validado conforme as datas do registro 0000.', c:'Troca pelo código da versão vigente no período.', d:true, s:'erro'},

  NUMERO:  {g:'Campos', t:'Número fora do formato', e:'Valores usam vírgula como decimal e não têm separador de milhar nem símbolo.', c:'Acerta vírgula, ponto, símbolo e zeros excedentes.', d:true, s:'erro'},
  DECIMAL: {g:'Campos', t:'Casas decimais a mais', e:'O campo tem mais casas decimais que o leiaute permite.', c:'Arredonda para a quantidade de casas do leiaute. Muda o valor informado.', d:false, s:'erro'},
  NEGAT:   {g:'Campos', t:'Valor negativo', e:'Os valores da escrituração são informados sem sinal.', c:'', s:'erro'},
  MASCARA: {g:'Campos', t:'CNPJ, CPF, CEP, chave ou data com máscara', e:'Esses campos são informados sem pontos, barras ou traços, e datas no formato ddmmaaaa.', c:'Remove a máscara e acerta a data.', d:true, s:'erro'},
  ZEROS:   {g:'Campos', t:'Faltam zeros à esquerda', e:'Campos de tamanho fixo, como CST, CNPJ e NCM, precisam vir completos.', c:'Completa com zeros à esquerda.', d:true, s:'erro'},
  TAMANHO: {g:'Campos', t:'Código com tamanho diferente do leiaute', e:'O conteúdo não cabe no campo ou não tem o tamanho exigido.', c:'', s:'erro'},
  CORTE:   {g:'Campos', t:'Texto maior que o campo', e:'Nome, endereço ou descrição passou do limite de caracteres.', c:'Corta o texto no limite do campo.', d:true, s:'erro'},
  VALIDO:  {g:'Campos', t:'Conteúdo não permitido no campo', e:'O guia lista os valores aceitos e este não é um deles.', c:'', s:'erro'},
  OBRIG:   {g:'Campos', t:'Campo obrigatório vazio', e:'O leiaute marca o campo como obrigatório.', c:'', s:'erro'},
  ZERADO:  {g:'Campos', t:'Valor obrigatório vazio', e:'O leiaute exige um valor, mesmo que seja zero.', c:'Preenche com 0,00. Confirme antes que o valor é mesmo zero.', d:false, s:'erro'},
  DATA:    {g:'Campos', t:'Data inválida ou fora do período', e:'A data não existe ou passa do fim do período da escrituração.', c:'', s:'erro'},
  DOCID:   {g:'Campos', t:'CNPJ ou CPF inválido', e:'O dígito verificador não confere.', c:'', s:'erro'},

  DUPCAD:  {g:'Cadastros', t:'Cadastro repetido idêntico', e:'O mesmo código não pode aparecer duas vezes na tabela.', c:'Mantém o primeiro e remove a repetição.', d:true, s:'erro'},
  DUPDIF:  {g:'Cadastros', t:'Mesmo código com dados diferentes', e:'O código foi usado para dois cadastros distintos.', c:'', s:'erro'},
  SEMCAD:  {g:'Cadastros', t:'Código usado sem cadastro', e:'O documento cita um código que não está na tabela do bloco 0.', c:'', s:'erro'},
  UNID:    {g:'Cadastros', t:'Unidade de medida sem cadastro', e:'Toda unidade usada precisa do registro 0190.', c:'Cria o registro 0190 da unidade.', d:true, s:'erro'},
  SEMUSO:  {g:'Cadastros', t:'Cadastro que ninguém usa', e:'O guia pede só os códigos citados nos demais registros.', c:'Remove o cadastro sem uso.', d:'icms', s:'aviso'},

  CANCEL:  {g:'Documentos', t:'Documento cancelado com dados demais', e:'Documento cancelado leva só a identificação e não tem registros filhos.', c:'Esvazia os demais campos e remove os registros filhos.', d:true, s:'erro'},
  NFCE:    {g:'Documentos', t:'NFC-e com campos que devem ficar vazios', e:'Na NFC-e (modelo 65) participante, ST, IPI, PIS e Cofins não são informados no C100.', c:'Esvazia esses campos.', d:true, s:'erro'},
  CHAVE:   {g:'Documentos', t:'Chave de acesso inválida ou divergente', e:'A chave tem dígito errado, está repetida ou não combina com modelo, série e número.', c:'', s:'erro'},
  CFOP:    {g:'Documentos', t:'CFOP não combina com entrada ou saída', e:'Entradas usam CFOP 1, 2 ou 3. Saídas usam 5, 6 ou 7.', c:'', s:'erro'},
  CST:     {g:'Documentos', t:'CST não combina com os valores', e:'O CST informado exige, ou proíbe, base, alíquota e imposto.', c:'', s:'aviso'},
  ANALIT:  {g:'Documentos', t:'C190 repetido na mesma nota', e:'Só pode haver um C190 para cada combinação de CST, CFOP e alíquota.', c:'Soma os repetidos em um único registro.', d:true, s:'erro'},
  SEMITEM: {g:'Documentos', t:'Documento sem os registros filhos exigidos', e:'O guia exige detalhamento para documentos regulares.', c:'', s:'erro'},
  SOMADOC: {g:'Documentos', t:'Total do documento diferente da soma', e:'O cabeçalho não bate com a soma dos registros filhos.', c:'', s:'erro'},
  CALCULO: {g:'Documentos', t:'Imposto diferente de base × alíquota', e:'A diferença passa do arredondamento.', c:'', s:'aviso'},

  RECEITA: {g:'Apuração', t:'Código de receita vazio ou repetido (M205/M605)', e:'Cada linha do M205 e do M605 precisa do código de receita da DCTF, sem repetir.', c:'Soma no registro do mesmo campo que já tem código. O total a recolher não muda.', d:true, s:'erro'},
  CREDITO: {g:'Apuração', t:'Crédito diferente de base × alíquota (M100/M500)', e:'Pelo guia, o VL_CRED é a base vezes a alíquota dividida por 100. O sistema somou o crédito item a item e o arredondamento gerou diferença de centavos.', c:'Recalcula o crédito e ajusta em cascata o crédito disponível, o descontado, o saldo, o M200/M600 e o M205/M605. Isso muda o valor a recolher.', d:true, s:'erro'},
  APURA:   {g:'Apuração', t:'Apuração não fecha', e:'O valor não corresponde ao cálculo previsto no guia.', c:'', s:'erro'},
  LC224:   {g:'Apuração', t:'Ajuste da LC 224/2025 sem o C110', e:'A Nota Técnica 12/2026 pede a informação complementar no C110 dos documentos sujeitos à redução linear.', c:'', s:'aviso'}
};

const FFFD = '�';
const PALAVRAS = ('redução benefícios benefício operação operações não são à é já até açúcar café pão pães água gás óleo óleos sabão limão feijão macarrão maçã mamão leitão coração camarão ' +
  'representação representações distribuição distribuidora comércio indústria indústrias industrialização serviço serviços peças peça preço preços praça calçado calçados endereço ' +
  'bonificação devolução devoluções substituição tributária tributário tributação mercadoria energia elétrica elétrico eletrônica eletrônico eletrônicos crédito créditos débito débitos ' +
  'cálculo alíquota isenção isento suspensão importação exportação aquisição aquisições prestação transferência remessa armazém depósito depósitos matéria matérias-prima imobilizado ' +
  'consignação demonstração doação conserto consumação comunicação telecomunicação alimentação alimentícios alimentício laticínios laticínio higiênico higiene cosméticos farmacêutico farmacêutica médico médicos ' +
  'cerâmica plástico plásticos metálico metálica metalúrgica química químico químicos gráfica gráfico automóveis móveis imóveis veículo veículos combustível combustíveis lubrificação manutenção ' +
  'construção construções materiais informática tecnologia técnico técnica técnicos assistência licença licenças locação mão fração padrão irmão irmãos joão josé antônio antônia mário márcio márcia cláudio cláudia ' +
  'sebastião conceição assunção paraíso paraíba paraná goiás pará amapá maranhão ceará piauí rondônia brasília goiânia belém uberlândia ribeirão sertão região rodovia avenida jardim são santo estação ' +
  'número código descrição observação informação informações complementação período contábil contribuição contribuições apuração dedução obrigação lançamento pagamento receita férias salário ' +
  'sítio chácara distrito fábrica gonçalves gonçalo mendonça araújo magalhães guimarães simões cândido estância três tiradentes açaí pêssego abóbora orgânico integral sódio cálcio amônia álcool etílico hidratação ação emissão conexão extensão').split(' ');
const DIC = new Map();
for (const w of PALAVRAS) for (const v of [w, w.toUpperCase(), w[0].toUpperCase() + w.slice(1)]) {
  for (const k of [1, 2]) { const p = v.replace(/[^\x00-\x7f]/g, FFFD.repeat(k)); if (p !== v && !DIC.has(p)) DIC.set(p, v); }
}
DIC.delete(FFFD);
const SUFIXOS = [[/��O\b/g, 'ÇÃO'], [/��ES\b/g, 'ÇÕES'], [/��o\b/g, 'ção'], [/��es\b/g, 'ções'], [/�AO\b/g, 'ÇAO'], [/([A-Z])�O\b/g, '$1ÃO'], [/([a-z])�o\b/g, '$1ão'], [/�NCIA\b/g, 'ÊNCIA'], [/�ncia\b/g, 'ência']];
function refazAcentos(s) {
  if (/[ÃÂ][\u0080-¿]/.test(s)) {
    try {
      const b = new Uint8Array(s.length); let ok = true;
      for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 255) { ok = false; break; } b[i] = c; }
      if (ok) s = new TextDecoder('utf-8', {fatal:true}).decode(b);
    } catch (e) { /* não era texto duplamente codificado */ }
  }
  if (!s.includes(FFFD)) return s;
  s = s.replace(/[A-Za-z�-]*�[A-Za-z�-]*/g, w => DIC.get(w) || w);
  s = s.replace(/(^|\s)�(?=\s)/g, (m, a) => a + 'à');
  for (const [a, b] of SUFIXOS) s = s.replace(a, b);
  return s;
}
const TROCA = {'–':'-','—':'-','‘':"'",'’':"'",'“':'"','”':'"','•':'-','…':'...','€':'EUR','™':'',' ':' ','Š':'S','š':'s','Ž':'Z','ž':'z','Œ':'OE','œ':'oe'};
function paraLatin1(s) {
  const b = new Uint8Array(s.length * 3); let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c < 256) { b[n++] = c; continue; }
    const t = ch in TROCA ? TROCA[ch] : ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    for (const x of (t === ch ? '?' : t)) b[n++] = x.charCodeAt(0) < 256 ? x.charCodeAt(0) : 63;
  }
  return b.slice(0, n);
}

/* ---------- utilidades ---------- */
const so = s => s.replace(/\D/g, '');
const cent = s => { if (!s) return 0; const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? Math.round(v * 100) : 0; };
const num = s => { if (!s) return 0; const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : 0; };
const reais = c => { const n = c < 0 ? '-' : ''; c = Math.abs(c); return n + Math.floor(c / 100) + ',' + String(c % 100).padStart(2, '0'); };
const brl = c => { const [a, b] = reais(c).split(','); return 'R$ ' + a.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + b; };
function dataOk(s) {
  if (!/^\d{8}$/.test(s)) return false;
  const d = +s.slice(0, 2), m = +s.slice(2, 4), a = +s.slice(4);
  return a > 1900 && m > 0 && m < 13 && d > 0 && d <= new Date(Date.UTC(a, m, 0)).getUTCDate();
}
const iso = s => s.slice(4) + s.slice(2, 4) + s.slice(0, 2);
const val48 = c => c.charCodeAt(0) - 48;
function cnpjOk(s) {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(s) || /^(\d)\1{13}$/.test(s)) return false;
  for (const n of [12, 13]) {
    let t = 0, p = n - 7;
    for (let i = 0; i < n; i++) { t += val48(s[i]) * p; p = p === 2 ? 9 : p - 1; }
    const r = t % 11; if (+s[n] !== (r < 2 ? 0 : 11 - r)) return false;
  }
  return true;
}
function cpfOk(s) {
  if (!/^\d{11}$/.test(s) || /^(\d)\1{10}$/.test(s)) return false;
  for (const n of [9, 10]) { let t = 0; for (let i = 0; i < n; i++) t += +s[i] * (n + 1 - i); if (+s[n] !== (t * 10 % 11) % 10) return false; }
  return true;
}
function chaveOk(s) {
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(s)) return false;
  let t = 0, p = 2;
  for (let i = 42; i >= 0; i--) { t += val48(s[i]) * p; p = p === 9 ? 2 : p + 1; }
  const r = t % 11; return +s[43] === (r < 2 ? 0 : 11 - r);
}
const UNIDADES = {UN:'UNIDADE',UND:'UNIDADE DE MEDIDA',UNID:'UNIDADE DE MEDIDA',KG:'QUILOGRAMA',G:'GRAMA',GR:'GRAMA',L:'LITRO',LT:'LITRO',ML:'MILILITRO',CX:'CAIXA',PC:'PECA',PCT:'PACOTE',PT:'PACOTE',FD:'FARDO',DZ:'DUZIA',M:'METRO',MT:'METRO',M2:'METRO QUADRADO',M3:'METRO CUBICO',SC:'SACO',TON:'TONELADA',T:'TONELADA',BD:'BALDE',BDJ:'BANDEJA',GL:'GALAO',GF:'GARRAFA',LA:'LATA',RL:'ROLO',PAR:'PAR',CJ:'CONJUNTO',KIT:'KIT DE PRODUTOS',MIL:'MILHEIRO',CT:'CARTELA',CD:'CARTELA DE PRODUTOS',PO:'POTE',TB:'TUBO',VD:'VIDRO',KWH:'QUILOWATT-HORA'};
const CANCELADO = new Set(['02', '03', '04', '05']);
const CADASTRO = {'0150':1, '0190':1, '0200':1, '0300':1, '0400':1, '0450':1, '0460':1, '0600':2, '0500':5};
const TEXTOLIVRE = /^(NOME|DESC|DESCR|END|COMPL|BAIRRO|TXT|INF|FANTASIA|EMAIL|NUM$|OBS|MARCA)/;
const LIMITE = 400;

/* o conteúdo tem o tipo de cada campo? evita deslocar colunas ao acertar a quantidade */
function combina(f, C) {
  for (let i = 1; i < C.length; i++) {
    const v = (f[i] || '').trim(), c = C[i];
    if (v === '') { if (c[5] && c[6] && !/^VL_/.test(c[0])) return false; continue; }
    if (c[1] === 'N' && !/^[-\d.,\/\s%R$]+$/.test(v) && !/^(CNPJ|CHV|CHAVE|COD_|NUM_)/.test(c[0])) return false;
    if (c[2] && v.length > c[2] + 6 && !TEXTOLIVRE.test(c[0])) return false;
    if (c[3] && c[1] === 'C' && c[2] && v.length !== c[2]) return false;
    if (/^COD_(GEN|NCM|MUN)/.test(c[0]) && c[2] && v.length > c[2]) return false;
  }
  return true;
}

/* ---------- processamento ---------- */
function processar(bytes, regras, op) {
  op = op || {};
  const ach = {}, mapa = {}, tipoDef = {v: null};
  const ligada = id => { const r = REGRAS[id]; if (!r.c) return false; if (r.fixo) return true; if (op.regras && id in op.regras) return op.regras[id]; return typeof r.d === 'string' ? r.d === tipoDef.v : !!r.d; };
  function nota(id, l, campo, msg, de, para, ok, grav) {
    const a = ach[id] || (ach[id] = {n:0, ok:0, erro:0, aviso:0, itens:[]});
    a.n++; if (ok) a.ok++; else a[grav || REGRAS[id].s]++;
    const bl = (l && l.f[0] || campo || '').charAt(0), mp = mapa[bl] || (mapa[bl] = {ok:0, erro:0, aviso:0}); mp[ok ? 'ok' : grav || REGRAS[id].s]++;
    if (a.itens.length < LIMITE) a.itens.push({l: l ? l.o : 0, reg: l ? l.f[0] : '', campo: campo || '', msg, de: de == null ? '' : String(de), para: para == null ? '' : String(para), ok: ok ? 1 : 0, g: ok ? '' : grav || REGRAS[id].s});
  }

  /* 1. bytes -> linhas */
  let ini = 0, fim = bytes.length;
  if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) ini = 3;
  const bom = ini === 3;
  let temAssin = false;
  for (let i = fim - 6; i >= ini; i--) {
    if (bytes[i] === 124 && bytes[i+1] === 57 && bytes[i+2] === 57 && bytes[i+3] === 57 && bytes[i+4] === 57 && bytes[i+5] === 124 && (i === ini || bytes[i-1] === 10 || bytes[i-1] === 13)) {
      let j = i + 6; while (j < fim && bytes[j] !== 10 && bytes[j] !== 13) j++;
      let k = j; while (k < fim && (bytes[k] <= 32 || bytes[k] === 26)) k++;
      if (k < fim) { temAssin = true; fim = j; }
      break;
    }
  }
  const corpo = bytes.subarray(ini, fim);
  let txt, utf = false, ascii = true;
  for (let i = 0; i < corpo.length; i++) if (corpo[i] > 127) { ascii = false; break; }
  if (ascii) txt = new TextDecoder('latin1').decode(corpo);
  else { try { txt = new TextDecoder('utf-8', {fatal:true}).decode(corpo); utf = true; } catch (e) { let p = []; for (let i = 0; i < corpo.length; i += 32768) p.push(String.fromCharCode.apply(null, corpo.subarray(i, i + 32768))); txt = p.join(''); } }
  const brutas = txt.split(/\r\n|\n|\r/);
  const semCrlf = /[^\r]\n|\r[^\n]/.test(txt.slice(0, 200000));
  if (brutas.length && brutas[brutas.length - 1] === '') brutas.pop();
  const ed = op.edicoes || {};
  let linhas = [];
  const inicioReg = /^\s*\|?[0-9A-Z]\d{3}\|/;
  for (let i = 0; i < brutas.length; i++) {
    let s = brutas[i]; const o = i + 1;
    if (o in ed) { if (ed[o] === null) continue; s = ed[o]; }
    if (s.trim() === '' || s === '\x1a') { nota('LINHA', {o, f:['']}, '', 'Linha em branco', '', 'removida', 1); continue; }
    const ant = linhas[linhas.length - 1];
    if (ant && !ant.s.trimEnd().endsWith('|') && !inicioReg.test(s)) { nota('LINHA', {o, f:['']}, '', 'Registro partido em duas linhas', s.slice(0, 80), 'unida à linha ' + ant.o, 1); ant.s = ant.s.trimEnd() + ' ' + s.trimStart(); continue; }
    linhas.push({o, s});
  }
  for (const l of linhas) {
    let t = l.s.trim();
    const a = !t.startsWith('|'), b = !t.endsWith('|') || t.length < 2;
    if (a) t = '|' + t; if (b) t += '|';
    l.f = t.slice(1, -1).split('|');
    if (a || b) nota('LINHA', l, '', a && b ? 'Faltam as barras do começo e do fim' : a ? 'Falta a barra no começo' : 'Falta a barra no final', l.s.slice(0, 120), t.slice(0, 120), 1);
    l.s = null;
  }

  /* 2. identifica a escrituração */
  const z = linhas.find(l => l.f[0] === '0000');
  if (!z) return {fatal: 'Não encontrei o registro 0000. O arquivo é mesmo um SPED Fiscal ou Contribuições (.txt)?'};
  const so8 = s => /^\d{8}$/.test(so(s || ''));
  let tipo = null;
  if (so8(z.f[3]) && so8(z.f[4])) tipo = 'icms'; else if (so8(z.f[5]) && so8(z.f[6])) tipo = 'contrib';
  if (!tipo) return {fatal: /^(LECD|LECF)$/.test(z.f[1] || '') ? 'Este arquivo é da ECD ou da ECF. O app trata só SPED Fiscal e Contribuições.' : 'O registro 0000 não tem as datas no lugar esperado, então não dá para saber se é Fiscal ou Contribuições. Linha ' + z.o + '.'};
  tipoDef.v = tipo;
  const R = regras[tipo], L = R.reg, V = R.val, I = {}, pos = {};
  Object.keys(L).forEach((k, i) => { pos[k] = i; const m = I[k] = {}; L[k].f.forEach((c, j) => { if (!(c[0] in m)) m[c[0]] = j; }); });
  const iDt = tipo === 'icms' ? 3 : 5;
  const dini = so(z.f[iDt]), dfin = so(z.f[iDt + 1]);
  if (bom || (utf && !ascii)) nota('CODIF', null, '', 'Arquivo em UTF-8' + (bom ? ' com BOM' : ''), 'UTF-8', 'ISO-8859-1', 1);
  if (semCrlf) nota('LINHA', null, '', 'Quebras de linha fora do padrão Windows', 'LF', 'CRLF', 1);
  if (temAssin) nota('ASSIN', null, '', 'Conteúdo depois do registro 9999', 'assinatura', 'removida', 1);

  /* versão do leiaute */
  let vig = null, antiga = false;
  if (dataOk(dini)) for (const v of R.versoes.concat(R.ant)) if (iso(dini) >= iso(v[1]) && (!v[2] || iso(dini) <= iso(v[2]))) { vig = v[0]; antiga = R.ant.includes(v); }
  if (!vig && dataOk(dini)) antiga = true;
  if (vig && z.f[1] !== vig) { const ok = ligada('VERSAO'); nota('VERSAO', z, 'COD_VER', 'Para ' + dini.slice(2, 4) + '/' + dini.slice(4) + ' a versão vigente é ' + vig, z.f[1], vig, ok); if (ok) z.f[1] = vig; }
  const nVer = vig ? +vig : 99;
  const campos = {}; for (const k in L) campos[k] = L[k].f.filter(c => !c[7] || c[7] <= nVer || antiga);
  if (dataOk(dini) && dataOk(dfin)) {
    if (dini.slice(2) !== dfin.slice(2)) nota('DATA', z, 'DT_FIN', 'Início e fim do período em meses diferentes', dini + ' a ' + dfin, '', 0);
    else if (iso(dini) > iso(dfin)) nota('DATA', z, 'DT_FIN', 'Fim do período antes do início', dini + ' a ' + dfin, '', 0);
  }
  const contOrig = {}; for (const l of linhas) contOrig[l.f[0]] = (contOrig[l.f[0]] || 0) + 1;
  const totalOrig = linhas.length;

  /* 3. campo a campo */
  let pai = null;
  for (const l of linhas) {
    const r = l.f[0].trim().toUpperCase(); if (r !== l.f[0]) l.f[0] = r;
    const C = campos[r];
    if (!C) { nota('REGINV', l, '', 'Registro ' + r.slice(0, 12) + ' não existe no leiaute', l.f.join('|').slice(0, 100), '', 0); l.inv = 1; continue; }
    const f = l.f;
    if (r === 'C100' || r === 'D100' || r === 'C500' || r === 'D500' || r === 'A100' || r === 'D700') pai = f;
    if (f.length !== C.length) {
      const antes = f.length; let ok = false;
      if (!antiga && ligada('CAMPOS')) {
        if (f.length > C.length && f.slice(C.length).every(x => x.trim() === '') && combina(f, C)) { f.length = C.length; ok = true; }
        else if (f.length === C.length + 1) { /* barra vertical dentro de um texto */
          const cand = []; for (let j = 1; j < C.length; j++) if (C[j][1] === 'C' && TEXTOLIVRE.test(C[j][0]) && f[j] && f[j + 1]) { const g = f.slice(); g.splice(j, 2, f[j] + ' ' + f[j + 1]); if (combina(g, C)) cand.push(g); }
          if (cand.length === 1) { l.f.splice(0, f.length, ...cand[0]); ok = true; }
        }
        else if (f.length < C.length && C.slice(f.length).every(c => !c[5] && !c[6])) { while (f.length < C.length) f.push(''); ok = true; }
      }
      nota('CAMPOS', l, '', 'Tem ' + antes + ' campos e o leiaute pede ' + C.length + (antes > C.length && !ok ? '. Veja se há uma barra vertical dentro de algum texto' : ''), antes, ok ? C.length : '', ok, antiga ? 'aviso' : 'erro');
      if (!ok) { l.des = 1; continue; }
    }
    const iSit = I[r].COD_SIT, sit = iSit != null ? f[iSit].trim().padStart(2, '0') : null;
    const canc = sit && CANCELADO.has(sit), livre = sit && /^0[6-9]|10$/.test(sit);
    const dom = I[r].IND_OPER != null && /^[01]$/.test(f[I[r].IND_OPER]) ? f[I[r].IND_OPER] : (pai && r[0] === pai[0][0] ? pai[1] : '0');
    const kO = dom === '1' ? 6 : 5;
    for (let i = 1; i < C.length; i++) {
      const c = C[i], nm = c[0], N = c[1] === 'N'; let v = f[i];
      if (v === '') {
        if (c[kO] && !canc && !livre && r !== '9900') obrig(l, r, i, c);
        continue;
      }
      const orig = v;
      /* texto */
      if (/[\x00-\x1f\x7f]|^\s|\s$/.test(v)) { const n = v.replace(/[\x00-\x1f\x7f]+/g, ' ').trim(); const ok = ligada('ESPACO'); nota('ESPACO', l, nm, 'Espaço ou caractere de controle', v, n, ok); if (ok) f[i] = v = n; if (v === '') continue; }
      if (!N && (v.includes(FFFD) || /[ÃÂ][\u0080-¿]/.test(v))) {
        const n = refazAcentos(v), ok = ligada('TEXTO') && n !== v && !n.includes(FFFD);
        if (n !== v || v.includes(FFFD)) nota('TEXTO', l, nm, ok ? 'Acentos refeitos' : 'Caractere perdido, corrija o texto', v, ok ? n : '', ok);
        if (ok) f[i] = v = n;
      }
      /* máscaras */
      const docNum = /^(CNPJ|CPF)/.test(nm), ehChave = /^(CHV|CHAVE)/.test(nm), ehData = /^(DT_|DATA)/.test(nm) && c[2] === 8, ehCep = nm === 'CEP';
      if ((docNum || ehChave || ehCep) && /[.\-\/\s]/.test(v)) { const n = v.replace(/[.\-\/\s]/g, ''), ok = ligada('MASCARA'); nota('MASCARA', l, nm, 'Informado com máscara', v, n, ok); if (ok) f[i] = v = n; }
      if (ehData && !/^\d{8}$/.test(v)) {
        let n = '', m;
        if ((m = v.match(/^(\d{4})-(\d\d)-(\d\d)/))) n = m[3] + m[2] + m[1];
        else if ((m = v.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/))) n = m[1].padStart(2, '0') + m[2].padStart(2, '0') + m[3];
        else if (/^\d{7}$/.test(v)) n = '0' + v;
        const ok = n && dataOk(n) && ligada('MASCARA');
        if (ok) { nota('MASCARA', l, nm, 'Data fora do formato ddmmaaaa', v, n, 1); f[i] = v = n; }
      }
      if (ehData) { if (!dataOk(v)) nota('DATA', l, nm, 'Data inválida', v, '', 0); continue; }
      if (docNum) {
        if (/^CPF_CNPJ|^CNPJ_CPF/.test(nm)) { if (!(cnpjOk(v) || cpfOk(v))) nota('DOCID', l, nm, 'CNPJ ou CPF inválido', v, '', 0); continue; }
        const T = /^CNPJ/.test(nm) ? 14 : 11, F = T === 14 ? cnpjOk : cpfOk;
        if (v.length < T && /^\d+$/.test(v) && v.length >= T - 4) { const n = v.padStart(T, '0'); if (F(n)) { const ok = ligada('ZEROS'); nota('ZEROS', l, nm, 'Documento sem os zeros à esquerda', v, n, ok); if (ok) { f[i] = n; continue; } } }
        if (!F(f[i])) nota('DOCID', l, nm, (T === 14 ? 'CNPJ' : 'CPF') + ' inválido', f[i], '', 0);
        continue;
      }
      if (ehChave) { if (/^\d*$/.test(v) && v.length !== 44 && c[2] === 44) nota('CHAVE', l, nm, 'A chave tem ' + v.length + ' dígitos, o certo é 44', v, '', 0); else if (c[2] === 44 && !chaveOk(v)) nota('CHAVE', l, nm, 'Dígito verificador da chave não confere', v, '', 0); continue; }
      /* números com decimais */
      const decimal = N && (c[4] > 0 || /^(VL_|QTD|QUANT|ALIQ|VOL_|PESO|VAL_)/.test(nm));
      if (decimal) {
        const D = c[4] || 6;
        if (!/^-?\d+(,\d+)?$/.test(v)) {
          let n = null, t = v.replace(/R\$|%|\s/g, '');
          if (/^-?\d+(,\d+)?$/.test(t)) n = t;
          else if (/^-?\d{1,3}(\.\d{3})+,\d*$/.test(t)) n = t.replace(/\./g, '').replace(/,$/, '');
          else if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(t)) n = t.replace(/,/g, '').replace('.', ',');
          else if (/^-?\d*\.\d+$/.test(t) && !(/^-?\d{1,3}\.\d{3}$/.test(t) && D < 3)) n = t.replace('.', ',').replace(/^(-?),/, '$10,');
          else if (/^-?\d*,\d+$/.test(t)) n = t.replace(/^(-?),/, '$10,');
          else if (/^-?\d+[.,]$/.test(t)) n = t.slice(0, -1);
          const ok = n !== null && ligada('NUMERO');
          nota('NUMERO', l, nm, n !== null ? 'Número fora do formato' : 'Não dá para interpretar este número com segurança', v, ok ? n : '', ok);
          if (!ok) continue; f[i] = v = n;
        }
        const q = v.indexOf(',');
        if (c[4] > 0 && q >= 0 && v.length - q - 1 > c[4]) {
          const sobra = v.slice(q + 1 + c[4]);
          if (/^0+$/.test(sobra)) { const n = v.slice(0, q + 1 + c[4]), ok = ligada('NUMERO'); nota('NUMERO', l, nm, 'Zeros decimais a mais', v, n, ok); if (ok) f[i] = v = n; }
          else { const n = (Math.round(parseFloat(v.replace(',', '.')) * Math.pow(10, c[4]) + 1e-7) / Math.pow(10, c[4])).toFixed(c[4]).replace('.', ','), ok = ligada('DECIMAL'); nota('DECIMAL', l, nm, 'São ' + (v.length - q - 1) + ' casas e o campo aceita ' + c[4], v, ok ? n : n + ' (sugestão)', ok); if (ok) f[i] = v = n; }
        }
        if (v[0] === '-' && num(v) !== 0) nota('NEGAT', l, nm, 'Valor negativo', v, '', 0);
        continue;
      }
      /* zeros à esquerda */
      if (c[3] && c[2] && v.length < c[2] && /^\d+$/.test(v) && /^(CST|COD_SIT|COD_NCM|COD_MOD$|COD_VER|IND_NAT_PJ|COD_GEN|TIPO_ITEM|NAT_BC_CRED|COD_CONT)/.test(nm)) {
        const n = v.padStart(c[2], '0'), ok = ligada('ZEROS'); nota('ZEROS', l, nm, 'O campo tem ' + c[2] + ' posições', v, n, ok); if (ok) f[i] = v = n;
      }
      if (N && !/^\d+$/.test(v)) { if (!(/^[0-9A-Z]+$/.test(v) && /^(COD_|NUM_)/.test(nm) && !/^COD_(MUN|PAIS|SIT|VER)/.test(nm))) nota('NUMERO', l, nm, 'O campo só aceita números', orig, '', 0); continue; }
      /* tamanho */
      if (c[2]) {
        if (c[3] && v.length !== c[2] && nm !== 'SUFRAMA') nota('TAMANHO', l, nm, 'Tem ' + v.length + ' posições, o leiaute pede ' + c[2], v, '', 0);
        else if (v.length > c[2]) {
          if (TEXTOLIVRE.test(nm) && !N) { const n = v.slice(0, c[2]).trimEnd(), ok = ligada('CORTE'); nota('CORTE', l, nm, v.length + ' caracteres em um campo de ' + c[2], v, n, ok); if (ok) f[i] = v = n; }
          else nota('TAMANHO', l, nm, 'Tem ' + v.length + ' posições, o limite é ' + c[2], v, '', 0);
        }
      }
      const vv = V[r] && V[r][nm];
      if (vv && !vv.includes(v) && r !== 'x001' && nm !== 'IND_MOV') nota('VALIDO', l, nm, 'Valores aceitos: ' + vv.join(', '), v, '', 0);
      else if (vv && tipo === 'icms' && r === 'C100' && nm === 'COD_SIT' && (v === '09' || v === '10') && nVer < 21) nota('VALIDO', l, nm, 'Os códigos 09 e 10 só valem a partir de 01/2027', v, '', 0);
    }
  }
  function obrig(l, r, i, c) {
    const nm = c[0], f = l.f, md = I[r].COD_MOD != null ? f[I[r].COD_MOD] : '';
    if (/^M[26]05$/.test(r) && nm === 'COD_REC') return; /* tratado na regra RECEITA */
    if (md === '65' && /^(COD_PART|IND_PGTO)$/.test(nm)) return;
    if (r === 'D100' && /^(63)$/.test(md)) return;
    if (c[4] >= 2 && /^VL_/.test(nm)) { const ok = ligada('ZERADO'); nota('ZERADO', l, nm, 'Valor obrigatório sem preenchimento', '', ok ? '0,00' : '', ok); if (ok) f[i] = '0,00'; return; }
    nota('OBRIG', l, nm, 'Campo obrigatório sem preenchimento', '', '', 0);
  }

  /* 4. hierarquia e ordem */
  const nivel = r => L[r] ? L[r].n : 0;
  const blocoDe = r => r === '0000' ? -1 : r === '9999' ? 99 : R.blocos.indexOf(r[0]);
  {
    const grupos = new Map();
    for (const l of linhas) { const b = l.inv ? (grupos.size ? [...grupos.keys()].pop() : -1) : blocoDe(l.f[0]); if (!grupos.has(b)) grupos.set(b, []); grupos.get(b).push(l); }
    let ult = -2, forabloco = false; const visto = new Set();
    for (const l of linhas) { if (l.inv) continue; const b = blocoDe(l.f[0]); if (b < ult && !visto.has(b)) { visto.add(b); forabloco = true; nota('ORDEM', l, '', 'Bloco ' + l.f[0][0] + ' fora da sequência', '', 'bloco movido para a posição certa', ligada('ORDEM')); } ult = Math.max(ult, b); }
    const saida = [];
    for (const b of [...grupos.keys()].sort((x, y) => x - y)) {
      const G = grupos.get(b), raiz = {fl: [], l: null}, ultimo = {}; let orf = false, mexeu = false;
      const pilha = []; const avisados = new Set();
      for (const l of G) {
        if (l.inv) { orf = true; continue; }
        const r = l.f[0], n = nivel(r), P = L[r].p, no = {l, r, fl: [], pai: null};
        if (n <= 1) { no.pai = raiz; }
        else {
          let p = ultimo[P], okp = !!p;
          for (let q = p; okp && q && q !== raiz; q = q.pai) if (q.r && ultimo[q.r] !== q) okp = false;
          if (!okp) { orf = true; if (!avisados.has(r)) avisados.add(r); nota('ORFAO', l, '', 'Falta o registro ' + P + ' antes deste', l.f.join('|').slice(0, 90), '', 0); no.pai = raiz; }
          else {
            no.pai = p;
            const irm = p.fl[p.fl.length - 1];
            if (irm && pos[irm.r] > pos[r]) { mexeu = true; nota('ORDEM', l, '', r + ' apareceu depois do ' + irm.r, '|' + l.f.join('|').slice(0, 80) + '|', 'movido para junto do ' + P, ligada('ORDEM')); no.mv = 1; }
            else if (pilha[n - 1] !== p) { mexeu = true; const ch = p; if (!ch.av) { ch.av = 1; nota('ORDEM', l, '', r + ' ficou separado do registro pai ' + P + ' (linha ' + p.l.o + ')', '|' + l.f.join('|').slice(0, 80) + '|', 'reagrupado', ligada('ORDEM')); } }
          }
        }
        if (n <= 1 && raiz.fl.length && pos[raiz.fl[raiz.fl.length - 1].r] > pos[r] && r[0] === raiz.fl[raiz.fl.length - 1].r[0]) { mexeu = true; nota('ORDEM', l, '', r + ' fora da sequência do bloco', '', 'movido', ligada('ORDEM')); }
        no.pai.fl.push(no); ultimo[r] = no; pilha[n] = no; pilha.length = n + 1;
      }
      if (orf || !mexeu || !ligada('ORDEM')) { for (const l of G) saida.push(l); continue; }
      const desce = no => {
        let ord = true; for (let i = 1; i < no.fl.length; i++) if (pos[no.fl[i - 1].r] > pos[no.fl[i].r]) { ord = false; break; }
        if (!ord) no.fl.sort((a, b) => pos[a.r] - pos[b.r]);
        for (const x of no.fl) { saida.push(x.l); desce(x); }
      };
      desce(raiz);
    }
    if (ligada('ORDEM') || !forabloco) linhas = saida;
  }

  /* índices de trabalho */
  const G = (l, nm) => { const i = I[l.f[0]][nm]; return i == null ? '' : (l.f[i] || ''); };
  const S = (l, nm, v) => { const i = I[l.f[0]][nm]; if (i != null) l.f[i] = v; };
  function filhos() { /* faixa de cada registro: [i, fim) */
    const p = []; for (let i = 0; i < linhas.length; i++) { const n = linhas[i].inv ? 9 : nivel(linhas[i].f[0]); while (p.length && p[p.length - 1][1] >= n) linhas[p.pop()[0]].fim = i; p.push([i, n]); } while (p.length) linhas[p.pop()[0]].fim = linhas.length;
  }
  filhos();
  const limpa = () => { linhas = linhas.filter(l => !l.x); filhos(); };

  /* 5. repetição do que é único */
  {
    const cont = {};
    const reg1 = new Set(Object.keys(L).filter(k => L[k].u));
    const pil = [];
    for (const l of linhas) {
      if (l.inv) continue; const r = l.f[0], n = nivel(r); pil[n] = l; pil.length = n + 1;
      if (!reg1.has(r)) continue;
      const dono = n > 1 ? pil[n - 1] : z; if (!dono) continue;
      const m = dono.cont || (dono.cont = {}); m[r] = (m[r] || 0) + 1;
      if (m[r] === 2) nota('UNICO', l, '', 'Mais de um ' + r + (n > 1 ? ' para o mesmo ' + L[r].p : ' no arquivo'), '', '', 0);
    }
  }

  /* 6. cadastros repetidos */
  {
    let dono = '', vis = {}, tira = false;
    for (let i = 0; i < linhas.length; i++) {
      const l = linhas[i]; if (l.inv || l.des) continue; const r = l.f[0]; if (r[0] !== '0') break;
      if (r === '0140') { dono = l.f[3]; vis = {}; }
      const k = CADASTRO[r]; if (!k) continue;
      const ch = r + '|' + (l.f[k] || '').toUpperCase(), a = vis[ch];
      if (!a) { vis[ch] = l; continue; }
      if (r === '0500' && a.f[1] !== l.f[1]) continue;
      if (a.f.join('|') === l.f.join('|')) { const ok = ligada('DUPCAD'); nota('DUPCAD', l, L[r].f[k][0], 'Repete a linha ' + a.o, l.f[k], ok ? 'removido' : '', ok); if (ok) { for (let j = i; j < l.fim; j++) if (!linhas[j].inv) linhas[j].x = 1; tira = true; } }
      else nota('DUPDIF', l, L[r].f[k][0], 'O código ' + l.f[k] + ' já está na linha ' + a.o + ' com outros dados', l.f.slice(2, 5).join(' | '), '', 0);
    }
    if (tira) limpa();
  }

  /* 7. documentos */
  const chaves = new Map(), docs = new Map(); let tira = false;
  const perFim = dataOk(dfin) ? iso(dfin) : '99999999';
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]; if (l.inv || l.des) continue; const r = l.f[0];
    if (!(r === 'C100' || r === 'D100' || r === 'C500' || r === 'D500' || r === 'A100' || r === 'D700')) continue;
    const sit = G(l, 'COD_SIT'), md = G(l, 'COD_MOD'), oper = I[r].IND_OPER != null ? G(l, 'IND_OPER') : '0', fl = linhas.slice(i + 1, l.fim).filter(x => !x.inv);
    const nCh = r === 'C100' ? 'CHV_NFE' : I[r].CHV_CTE != null ? 'CHV_CTE' : 'CHV_DOCE', ch = G(l, nCh);
    if (CANCELADO.has(sit) && (r === 'C100' || r === 'D100')) {
      const fica = new Set(['REG', 'IND_OPER', 'IND_EMIT', 'COD_MOD', 'COD_SIT', 'SER', 'SUB', 'NUM_DOC', nCh]);
      const sobra = tipo === 'icms' ? campos[r].filter((c, j) => !fica.has(c[0]) && l.f[j] !== '').map(c => c[0]) : [];
      if (sobra.length || fl.length) { const ok = ligada('CANCEL'); nota('CANCEL', l, '', 'Nota ' + G(l, 'NUM_DOC') + ' cancelada' + (sobra.length ? ', ' + sobra.length + ' campos preenchidos a mais' : '') + (fl.length ? ', ' + fl.length + ' registros filhos' : ''), sobra.slice(0, 5).join(', '), ok ? 'só a identificação' : '', ok); if (ok) { campos[r].forEach((c, j) => { if (tipo === 'icms' && !fica.has(c[0])) l.f[j] = ''; }); fl.forEach(x => x.x = 1); if (fl.length) tira = true; } }
    }
    if (r === 'C100' && md === '65' && tipo === 'icms' && !CANCELADO.has(sit)) {
      if (oper === '0') nota('VALIDO', l, 'COD_MOD', 'NFC-e não é escriturada nas entradas', '65', '', 0);
      const q = ['COD_PART', 'VL_BC_ICMS_ST', 'VL_ICMS_ST', 'VL_IPI', 'VL_PIS', 'VL_COFINS', 'VL_PIS_ST', 'VL_COFINS_ST'].filter(n => G(l, n) !== '');
      if (q.length) { const ok = ligada('NFCE'); nota('NFCE', l, q.length === 1 ? q[0] : '', 'NFC-e ' + G(l, 'NUM_DOC') + ' com ' + q.join(', '), q.map(n => G(l, n)).join(' | '), ok ? 'vazio' : '', ok); if (ok) q.forEach(n => S(l, n, '')); }
    }
    if (/^(55|65|57|67)$/.test(md)) {
      if (!ch) { if (sit !== '05') nota('CHAVE', l, nCh, 'Documento eletrônico sem chave de acesso', G(l, 'NUM_DOC'), '', 0); }
      else if (ch.length === 44) {
        if (chaves.has(ch)) nota('CHAVE', l, nCh, 'Chave já usada na linha ' + chaves.get(ch), ch, '', 0); else chaves.set(ch, l.o);
        if (ch.slice(20, 22) !== md) nota('CHAVE', l, 'COD_MOD', 'Na chave o modelo é ' + ch.slice(20, 22), md, '', 0);
        if (+ch.slice(25, 34) !== +G(l, 'NUM_DOC')) nota('CHAVE', l, 'NUM_DOC', 'Na chave o número é ' + (+ch.slice(25, 34)), G(l, 'NUM_DOC'), '', 0);
        const s = G(l, 'SER'); if (/^\d*$/.test(s) && +ch.slice(22, 25) !== +(s || 0)) nota('CHAVE', l, 'SER', 'Na chave a série é ' + ch.slice(22, 25), s, '', 0);
      }
    }
    if (CANCELADO.has(sit)) continue;
    const k = [r, oper, G(l, 'IND_EMIT'), G(l, 'IND_EMIT') === '0' ? '' : G(l, 'COD_PART'), md, sit, G(l, 'SER'), G(l, 'SUB'), G(l, 'NUM_DOC'), ch, r === 'C500' || r === 'D500' ? G(l, 'DT_DOC') : ''].join('|');
    if (G(l, 'NUM_DOC') && !ch) { if (docs.has(k)) nota('DUPDIF', l, 'NUM_DOC', 'Documento já lançado na linha ' + docs.get(k), G(l, 'NUM_DOC'), '', 0); else docs.set(k, l.o); }
    const dd = G(l, 'DT_DOC'), de = G(l, 'DT_E_S') || G(l, 'DT_A_P') || G(l, 'DT_ENT');
    if (dataOk(dd) && iso(dd) > perFim) nota('DATA', l, 'DT_DOC', 'Emissão depois do fim do período', dd, '', 0);
    if (dataOk(de) && iso(de) > perFim) nota('DATA', l, 'DT_E_S', 'Entrada ou saída depois do fim do período', de, '', 0);
    if (dataOk(de) && dataOk(dd) && iso(de) < iso(dd) && sit !== '08') nota('DATA', l, 'DT_E_S', 'Entrada ou saída antes da emissão', dd + ' / ' + de, '', 0);

    if (r === 'C100') {
      /* CFOP, CST e cálculo */
      const c190 = {}; let n190 = 0, nItem = 0; const sit06 = /^0[67]$/.test(sit);
      const soma = {bc:0, ic:0, bs:0, st:0, ip:0, pis:0, cof:0, merc:0, temRep:0};
      for (let j = i + 1; j < l.fim; j++) {
        const x = linhas[j]; if (x.inv || x.des || x.x) continue; const q = x.f[0];
        const cf = G(x, 'CFOP');
        if (cf && (q === 'C170' || q === 'C190' || q === 'C175') && (oper === '0' ? !/^[123]\d{3}$/.test(cf) : !/^[567]\d{3}$/.test(cf))) nota('CFOP', x, 'CFOP', (oper === '0' ? 'Nota de entrada' : 'Nota de saída') + ' ' + G(l, 'NUM_DOC') + ' com CFOP ' + cf, cf, '', 0);
        if (q === 'C170') { nItem++; soma.merc += cent(G(x, 'VL_ITEM')); }
        if ((q === 'C170' || q === 'C175') && tipo === 'contrib') {
          for (const t of ['PIS', 'COFINS']) {
            const cs = G(x, 'CST_' + t), bc = cent(G(x, 'VL_BC_' + t)), al = num(G(x, 'ALIQ_' + t)), vl = cent(G(x, 'VL_' + t));
            if (t === 'PIS') soma.pis += vl; else soma.cof += vl;
            if (cs && (oper === '0' ? +cs < 50 : +cs >= 50 && +cs !== 99 && cs !== '98') && !(oper === '1' && cs === '49')) nota('CST', x, 'CST_' + t, 'CST ' + cs + ' em nota de ' + (oper === '0' ? 'entrada' : 'saída'), cs, '', 0);
            if (/^0[46789]$/.test(cs) && vl > 0) nota('CST', x, 'VL_' + t, 'CST ' + cs + ' não gera contribuição, mas há valor', G(x, 'VL_' + t), '', 0);
            if (bc && al && Math.abs(bc * al / 100 - vl) > (q === 'C175' ? 5 : 1.5)) nota('CALCULO', x, 'VL_' + t, brl(bc) + ' × ' + G(x, 'ALIQ_' + t) + '% = ' + brl(Math.round(bc * al / 100)), G(x, 'VL_' + t), '', 0);
          }
          const a = G(x, 'CST_PIS'), b = G(x, 'CST_COFINS'); if (a && b && a !== b) nota('CST', x, 'CST_COFINS', 'CST do PIS (' + a + ') diferente do CST da Cofins (' + b + ')', b, '', 0);
        }
        if (q === 'C190' && tipo === 'icms') {
          n190++;
          const kk = G(x, 'CST_ICMS') + '|' + cf + '|' + num(G(x, 'ALIQ_ICMS')), a = c190[kk];
          if (a) {
            const ok = x.fim === j + 1 && a.fim <= j && ligada('ANALIT');
            nota('ANALIT', x, '', 'CST ' + G(x, 'CST_ICMS') + ', CFOP ' + cf + ' e alíquota ' + (G(x, 'ALIQ_ICMS') || '0') + ' já estão na linha ' + a.o, G(x, 'VL_OPR'), ok ? 'somado' : '', ok);
            if (ok) { for (const n of ['VL_OPR', 'VL_BC_ICMS', 'VL_ICMS', 'VL_BC_ICMS_ST', 'VL_ICMS_ST', 'VL_RED_BC', 'VL_IPI']) S(a, n, reais(cent(G(a, n)) + cent(G(x, n)))); x.x = 1; tira = true; }
          } else c190[kk] = x;
          const bc = cent(G(x, 'VL_BC_ICMS')), vi = cent(G(x, 'VL_ICMS')), al = num(G(x, 'ALIQ_ICMS')), cs = G(x, 'CST_ICMS').slice(-2);
          soma.bc += bc; soma.ic += vi; soma.bs += cent(G(x, 'VL_BC_ICMS_ST')); soma.st += cent(G(x, 'VL_ICMS_ST')); soma.ip += cent(G(x, 'VL_IPI'));
          if (/^(30|40|41|50|60)$/.test(cs) && (bc || vi || al)) nota('CST', x, 'CST_ICMS', 'CST ' + G(x, 'CST_ICMS') + ' exige base, alíquota e ICMS zerados', G(x, 'VL_BC_ICMS') + ' | ' + G(x, 'ALIQ_ICMS') + ' | ' + G(x, 'VL_ICMS'), '', 0, 'erro');
          if (oper === '1' && /^(00|10|20|70)$/.test(cs) && !sit06 && sit !== '08' && G(x, 'CST_ICMS').length === 3 && (!bc || !vi || !al)) nota('CST', x, 'CST_ICMS', 'CST ' + G(x, 'CST_ICMS') + ' na saída pede base, alíquota e ICMS maiores que zero', G(x, 'VL_BC_ICMS') + ' | ' + G(x, 'ALIQ_ICMS') + ' | ' + G(x, 'VL_ICMS'), '', 0);
          if (/^(20|70)$/.test(cs) && (sit === '00' || sit === '01') && !cent(G(x, 'VL_RED_BC'))) nota('CST', x, 'VL_RED_BC', 'CST ' + G(x, 'CST_ICMS') + ' exige o valor da redução da base', G(x, 'VL_RED_BC'), '', 0, 'erro');
          if (bc && al && Math.abs(bc * al / 100 - vi) > 5) nota('CALCULO', x, 'VL_ICMS', brl(bc) + ' × ' + G(x, 'ALIQ_ICMS') + '% = ' + brl(Math.round(bc * al / 100)), G(x, 'VL_ICMS'), '', 0);
        }
      }
      if (tipo === 'icms' && !n190) nota('SEMITEM', l, '', 'Nota ' + G(l, 'NUM_DOC') + ' sem o registro C190', '', '', 0);
      if (tipo === 'icms' && G(l, 'IND_EMIT') === '1' && !nItem && sit === '00') nota('SEMITEM', l, '', 'Nota de terceiros ' + G(l, 'NUM_DOC') + ' sem os itens (C170)', '', '', 0);
      if (tipo === 'contrib' && l.fim === i + 1) nota('SEMITEM', l, '', 'Nota ' + G(l, 'NUM_DOC') + (md === '65' ? ' sem o registro C175' : ' sem os itens (C170)'), '', '', 0);
      const conf = (nm, s, rot) => { if (G(l, nm) !== '' && cent(G(l, nm)) !== s) nota('SOMADOC', l, nm, 'Nota ' + G(l, 'NUM_DOC') + ': a soma ' + rot + ' dá ' + brl(s), G(l, nm), '', 0); };
      if (tipo === 'icms' && n190) { conf('VL_BC_ICMS', soma.bc, 'dos C190'); conf('VL_ICMS', soma.ic, 'dos C190'); conf('VL_BC_ICMS_ST', soma.bs, 'dos C190'); conf('VL_ICMS_ST', soma.st, 'dos C190'); conf('VL_IPI', soma.ip, 'dos C190'); if (nItem && G(l, 'IND_EMIT') === '1') conf('VL_MERC', soma.merc, 'dos itens'); }
      if (tipo === 'contrib' && l.fim > i + 1) for (const [n, s] of [['VL_PIS', soma.pis], ['VL_COFINS', soma.cof]]) if (G(l, n) !== '' && Math.abs(cent(G(l, n)) - s) > (md === '65' ? 5 : 1)) nota('SOMADOC', l, n, 'Nota ' + G(l, 'NUM_DOC') + ': a soma dos itens dá ' + brl(s), G(l, n), '', 0, 'aviso');
    }
  }
  if (tira) limpa();

  /* 8. M205/M605: código de receita */
  if (tipo === 'contrib') {
    let mudou = false;
    for (const [M, D, cod] of [['M200', 'M205', {'08':'691201', '12':'810902'}], ['M600', 'M605', {'08':'585601', '12':'217201'}]]) {
      const p = linhas.find(l => l.f[0] === M); if (!p || p.des) continue;
      const ds = linhas.filter(l => l.f[0] === D && !l.des);
      const com = {};
      for (const d of ds) if (d.f[2]) { const k = d.f[1] + '|' + d.f[2]; if (com[k]) { const ok = ligada('RECEITA'); nota('RECEITA', d, 'COD_REC', 'Código ' + d.f[2] + ' repetido para o campo ' + d.f[1], d.f[3], ok ? 'somado na linha ' + com[k].o : '', ok); if (ok) { com[k].f[3] = reais(cent(com[k].f[3]) + cent(d.f[3])); d.x = 1; mudou = true; } } else com[k] = d; }
      for (const d of ds) if (!d.f[2] && !d.x) {
        const al = Object.values(com).filter(x => x.f[1] === d.f[1]);
        if (al.length === 1 && ligada('RECEITA')) { const a = al[0], ant = a.f[3]; a.f[3] = reais(cent(ant) + cent(d.f[3])); nota('RECEITA', d, 'COD_REC', 'Sem código de receita. Valor ' + brl(cent(d.f[3])) + ' somado ao ' + a.f[2] + ' (linha ' + a.o + ')', ant + ' + ' + d.f[3], a.f[3], 1); d.x = 1; mudou = true; }
        else nota('RECEITA', d, 'COD_REC', 'Sem código de receita.' + (cod[d.f[1]] ? ' O código usual deste campo é ' + cod[d.f[1]] + ', confirme na DCTF' : ''), d.f[3], '', 0);
      }
    }
    if (mudou) limpa();
  }

  /* 9. referências aos cadastros */
  {
    const tipoRef = nm => /^COD_PART/.test(nm) ? '0150' : /^COD_ITEM|^COD_INS_SUBST/.test(nm) ? '0200' : /^UNID(_|$)/.test(nm) && nm !== 'UNID_IMOB' ? '0190' : nm === 'COD_NAT' ? '0400' : nm === 'COD_INF' ? '0450' : /^COD_(OBS|INF_OBS)$/.test(nm) ? '0460' : nm === 'COD_CTA' ? '0500' : nm === 'COD_CCUS' ? '0600' : null;
    const mapa = {}; for (const k in L) { mapa[k] = []; campos[k].forEach((c, j) => { const t = j && tipoRef(c[0]); if (t && L[t] && !(t === k && CADASTRO[k] === j)) mapa[k].push([j, t]); }); }
    const conta = () => { const u = {}; for (const l of linhas) { if (l.inv || l.des) continue; for (const [j, t] of mapa[l.f[0]]) { const v = l.f[j]; if (!v) continue; const m = u[t] || (u[t] = new Map()), k = t === '0190' ? v.toUpperCase() : v, a = m.get(k); if (a) a.n++; else m.set(k, {n:1, l, nm: campos[l.f[0]][j][0], v}); } } return u; };
    let uso = conta();
    const tem = {}; for (const l of linhas) { const k = CADASTRO[l.f[0]]; if (k && !l.des) (tem[l.f[0]] || (tem[l.f[0]] = new Map())).set(l.f[0] === '0190' ? (l.f[k] || '').toUpperCase() : l.f[k], l); }
    const novas = [];
    for (const t in uso) for (const [k, a] of uso[t]) {
      if (tem[t] && tem[t].has(k)) continue;
      const vez = a.n > 1 ? ' (' + a.n + ' usos)' : '';
      if (t === '0190') { const ok = ligada('UNID'), d = UNIDADES[k] && UNIDADES[k] !== k ? UNIDADES[k] : 'UNIDADE ' + k; nota('UNID', a.l, a.nm, 'Unidade ' + a.v + ' sem registro 0190' + vez, a.v, ok ? '|0190|' + a.v + '|' + d + '|' : '', ok); if (ok) novas.push({o:0, f:['0190', a.v, d]}); }
      else nota('SEMCAD', a.l, a.nm, 'Código ' + a.v + ' não está no registro ' + t + vez, a.v, '', 0, t === '0600' || t === '0500' && tipo === 'icms' ? 'aviso' : 'erro');
    }
    if (novas.length) {
      let p = -1; linhas.forEach((l, i) => { if (l.f[0] === '0190') p = i; }); if (p < 0) linhas.forEach((l, i) => { if (l.f[0] === '0150' || l.f[0] === '0175' || l.f[0] === '0140' && p < 0) p = i; });
      if (p >= 0) linhas.splice(p + 1, 0, ...novas); filhos();
    }
    for (const t of ['0200', '0150', '0190', '0400', '0450', '0460']) {
      if (!L[t]) continue; if (t === '0190') uso = conta(); let tirou = false; const u = uso[t] || new Map();
      for (let i = 0; i < linhas.length; i++) {
        const l = linhas[i]; if (l.f[0] !== t || l.des) continue; const v = t === '0190' ? (l.f[1] || '').toUpperCase() : l.f[1];
        if (!v || u.has(v)) continue;
        if (t === '0200' && linhas.slice(i + 1, l.fim).some(x => /^02(05|20|21|10)$/.test(x.f[0]))) continue;
        const ok = ligada('SEMUSO'); nota('SEMUSO', l, L[t].f[1][0], (l.f[2] || '').slice(0, 60), l.f[1], ok ? 'removido' : '', ok, tipo === 'icms' ? 'erro' : 'aviso');
        if (ok) { for (let j = i; j < l.fim; j++) if (!linhas[j].inv) linhas[j].x = 1; tirou = true; }
      }
      if (tirou) limpa();
    }
  }

  /* 10. apuração */
  const primeiro = r => linhas.find(l => l.f[0] === r && !l.des);
  const dif = (l, nm, esperado, porque, tol) => { if (Math.abs(cent(G(l, nm)) - esperado) > (tol || 0)) nota('APURA', l, nm, porque + ' = ' + brl(esperado), G(l, nm), reais(esperado) + ' (esperado)', 0); };
  if (tipo === 'contrib') {
    /* crédito = base × alíquota, com efeito em cascata até o DARF */
    for (const [C, A, D, nome] of [['M100', 'M200', 'M205', 'PIS'], ['M500', 'M600', 'M605', 'Cofins']]) {
      let mudou = false;
      for (const l of linhas) {
        if (l.f[0] !== C || l.des) continue; const f = l.f;
        if (/^(109|\d08)$/.test(f[1]) && f[1] !== '108' || f[2] === '1') continue;
        const q = num(f[5]), aq = num(f[6]), esp = q && aq ? Math.round(q * aq * 100) : Math.round(cent(f[3]) * num(f[4]) / 100);
        if (!f[3] && !q) continue;
        if (esp === cent(f[7])) continue;
        const ok = ligada('CREDITO');
        nota('CREDITO', l, 'VL_CRED', nome + ': ' + (q && aq ? 'quantidade × alíquota' : brl(cent(f[3])) + ' × ' + f[4] + '%') + ' = ' + brl(esp), f[7], ok ? reais(esp) : reais(esp) + ' (esperado)', ok);
        if (!ok) continue;
        f[7] = reais(esp);
        const disp = esp + cent(f[8]) - cent(f[9]) - cent(f[10]); f[11] = reais(disp);
        const desc = f[12] === '0' ? disp : Math.min(cent(f[13]), disp); f[13] = reais(desc); f[14] = reais(disp - desc);
        if (disp - desc > 0) nota('CREDITO', l, 'SLD_CRED', 'Sobrou saldo credor. Confira o controle de créditos (1100/1500)', '', reais(disp - desc), 0, 'aviso');
        mudou = true;
      }
      if (!mudou) continue;
      const g = linhas.find(l => l.f[0] === A && !l.des); if (!g) continue;
      const v = i => cent(g.f[i]), antes = v(12);
      const td = linhas.filter(l => l.f[0] === C && !l.des).reduce((s, l) => s + cent(l.f[13]), 0);
      g.f[2] = reais(td); g.f[4] = reais(Math.max(v(1) - v(2) - v(3), 0)); g.f[7] = reais(Math.max(v(4) - v(5) - v(6), 0)); g.f[12] = reais(v(7) + v(11));
      nota('CREDITO', g, 'VL_TOT_CONT_REC', nome + ' a recolher recalculado com o crédito corrigido', reais(antes), g.f[12], 1);
      const ds = linhas.filter(l => l.f[0] === D && l.f[1] === '08' && !l.des);
      if (ds.length === 1) { const de = ds[0].f[3]; ds[0].f[3] = g.f[7]; if (de !== g.f[7]) nota('CREDITO', ds[0], 'VL_DEBITO', 'Valor do DARF ajustado (código ' + ds[0].f[2] + ')', de, g.f[7], 1); }
      else if (ds.length > 1) nota('CREDITO', g, 'VL_CONT_NC_REC', 'Há mais de um ' + D + ' do campo 08. Distribua a diferença entre eles', '', g.f[7], 0);
    }
    for (const [a, t, X] of [['2', 'PIS', '1'], ['6', 'COFINS', '5']]) {
      const g = linhas.filter(l => l.f[0] === 'M' + a + '00' && !l.des)[0];
      if (g) {
        const v = i => cent(g.f[i]);
        dif(g, 'VL_TOT_CONT_NC_DEV', v(1) - v(2) - v(3), 'Contribuição do período menos créditos descontados');
        dif(g, 'VL_CONT_NC_REC', v(4) - v(5) - v(6), 'Devida menos retenções e deduções');
        dif(g, 'VL_CONT_CUM_REC', v(8) - v(9) - v(10), 'Cumulativa menos retenções e deduções');
        dif(g, 'VL_TOT_CONT_REC', v(7) + v(11), 'Não cumulativa mais cumulativa');
        const s = {'08':0, '12':0}; let n = 0; linhas.forEach(l => { if (l.f[0] === 'M' + a + '05' && !l.des) { n++; s[l.f[1]] = (s[l.f[1]] || 0) + cent(l.f[3]); } });
        if (v(7) !== s['08']) nota('APURA', g, 'VL_CONT_NC_REC', 'A soma dos M' + a + '05 do campo 08 dá ' + brl(s['08']), g.f[7], '', 0);
        if (v(11) !== s['12']) nota('APURA', g, 'VL_CONT_CUM_REC', 'A soma dos M' + a + '05 do campo 12 dá ' + brl(s['12']), g.f[11], '', 0);
        let per = {nc:0, cu:0};
        linhas.forEach(l => { if (l.f[0] === 'M' + a + '10' && !l.des) per[/^(5[1-9]|[67]\d)$/.test(l.f[1]) ? 'cu' : /^(01|02|03|04|3[12]|7[01])$/.test(l.f[1]) ? 'nc' : 'nc'] += cent(G(l, 'VL_CONT_PER')); });
        if (per.nc + per.cu !== v(1) + v(8) && !linhas.some(l => l.f[0] === 'M' + a + '10' && /^(7|99)/.test(l.f[1]))) nota('APURA', g, 'VL_TOT_CONT_NC_PER', 'A soma dos M' + a + '10 dá ' + brl(per.nc + per.cu), reais(v(1) + v(8)), '', 0);
      }
      for (let i = 0; i < linhas.length; i++) {
        const l = linhas[i]; if (l.des || l.inv) continue; const r = l.f[0];
        if (r === 'M' + a + '10') {
          const bc = cent(G(l, 'VL_BC_CONT')), aj = cent(G(l, 'VL_BC_CONT_AJUS')), al = num(G(l, 'ALIQ_' + t)), ap = cent(G(l, 'VL_CONT_APUR'));
          const ac = cent(l.f[4]), re = cent(l.f[5]);
          if (G(l, 'VL_BC_CONT_AJUS') !== '') dif(l, 'VL_BC_CONT_AJUS', bc + ac - re, 'Base mais acréscimos menos reduções');
          if (al && aj) dif(l, 'VL_CONT_APUR', Math.round(aj * al / 100), 'Base ajustada × alíquota', 1);
          dif(l, 'VL_CONT_PER', ap + cent(G(l, 'VL_AJUS_ACRES')) - cent(G(l, 'VL_AJUS_REDUC')) - cent(G(l, 'VL_CONT_DIFER')) + cent(G(l, 'VL_CONT_DIFER_ANT')), 'Apurada mais e menos ajustes e diferimentos');
          let sa = 0, sr = 0; for (let j = i + 1; j < l.fim; j++) if (linhas[j].f[0] === 'M' + a + '20') (linhas[j].f[1] === '1' ? sa += cent(linhas[j].f[2]) : sr += cent(linhas[j].f[2]));
          dif(l, 'VL_AJUS_ACRES', sa, 'Soma dos M' + a + '20 de acréscimo'); dif(l, 'VL_AJUS_REDUC', sr, 'Soma dos M' + a + '20 de redução');
        }
        if (r === 'M' + a + '20' || r === 'M' + X + '10') { let s = 0, n = 0; for (let j = i + 1; j < l.fim; j++) if (linhas[j].f[0] === r.slice(0, 3) + '5') { s += cent(linhas[j].f[1]); n++; } if (n) dif(l, 'VL_AJ', s, 'Soma do detalhamento ' + r.slice(0, 3) + '5'); }
        if (r === 'M' + (a === '2' ? '4' : '8') + '00') { let s = 0, n = 0; for (let j = i + 1; j < l.fim; j++) { s += cent(linhas[j].f[2]); n++; } if (n) dif(l, 'VL_TOT_REC', s, 'Soma do detalhamento por natureza'); else nota('SEMITEM', l, '', r + ' sem o detalhamento por natureza da receita', '', '', 0); }
        if (r === 'M' + X + '00') {
          const bc = cent(G(l, 'VL_BC_' + t)), al = num(G(l, 'ALIQ_' + t)), cr = cent(G(l, 'VL_CRED'));
          if (al && bc) dif(l, 'VL_CRED', Math.round(bc * al / 100), 'Base × alíquota', 1);
          dif(l, 'VL_CRED_DISP', cr + cent(G(l, 'VL_AJUS_ACRES')) - cent(G(l, 'VL_AJUS_REDUC')) - cent(G(l, 'VL_CRED_DIF') || G(l, 'VL_CRED_DIFER')), 'Crédito mais e menos ajustes');
          dif(l, 'SLD_CRED', cent(G(l, 'VL_CRED_DISP')) - cent(G(l, 'VL_CRED_DESC')), 'Disponível menos descontado');
          let s = 0, n = 0; for (let j = i + 1; j < l.fim; j++) if (linhas[j].f[0] === 'M' + X + '05') { s += cent(linhas[j].f[6]); n++; } if (n && bc) dif(l, 'VL_BC_' + t, s, 'Soma das bases dos M' + X + '05');
        }
      }
    }
    if (iso(dini) >= '20260401' && linhas.some(l => l.f[0] === 'M220' && l.f[3] === '11') && linhas.some(l => l.f[0] === 'C100') && !linhas.some(l => l.f[0] === 'C110')) nota('LC224', primeiro('M220'), 'COD_AJ', 'Há ajuste código 11 no M220 e nenhum C110 no arquivo. Confirme com o contador', '', '', 0);
  } else {
    const filhosDe = (i, reg) => { const o = []; for (let j = i + 1; j < linhas[i].fim; j++) if (linhas[j].f[0] === reg && !linhas[j].des) o.push(linhas[j]); return o; };
    const periodos = linhas.filter(l => l.f[0] === 'E100' && !l.des);
    for (let i = 0; i < linhas.length; i++) {
      const l = linhas[i]; if (l.f[0] !== 'E110' || l.des) continue;
      const v = k => cent(l.f[k]);
      const e = v(1) + v(2) + v(3) + v(4) - v(5) - v(6) - v(7) - v(8) - v(9), ap = Math.max(e, 0), ded = v(11);
      dif(l, 'VL_SLD_APURADO', ap, 'Débitos menos créditos');
      dif(l, 'VL_ICMS_RECOLHER', Math.max(ap - ded, 0), 'Saldo apurado menos deduções');
      dif(l, 'VL_SLD_CREDOR_TRANSPORTAR', e < 0 ? -e + ded : Math.max(ded - ap, 0), 'Saldo credor a transportar');
      const E100 = linhas.slice(0, i).reverse().find(x => x.f[0] === 'E100'), k100 = linhas.indexOf(E100); if (k100 < 0) continue;
      const aj = {}; for (const x of filhosDe(k100, 'E111')) { const c = x.f[1] || ''; if (c[2] === '0') aj[c[3]] = (aj[c[3]] || 0) + cent(x.f[3]); }
      for (const [k, nm] of [['0', 'VL_TOT_AJ_DEBITOS'], ['1', 'VL_ESTORNOS_CRED'], ['2', 'VL_TOT_AJ_CREDITOS'], ['3', 'VL_ESTORNOS_DEB']]) dif(l, nm, aj[k] || 0, 'Soma dos E111 de tipo ' + k);
      const or = filhosDe(k100, 'E116').reduce((s, x) => s + cent(x.f[2]), 0); if (or !== v(12) + v(14)) nota('APURA', l, 'VL_ICMS_RECOLHER', 'ICMS a recolher mais débitos especiais dá ' + brl(v(12) + v(14)) + ' e a soma dos E116 dá ' + brl(or), l.f[12], '', 0);
      if (periodos.length === 1) {
        let deb = 0, cre = 0, doc = null, ext = false;
        for (const x of linhas) {
          if (x.des || x.inv) continue; const r = x.f[0];
          if (/^(C100|C500|D100|D500|D700|C600|C700|C800|C860|C300|C350|C400|D300|D350|D400|D600|D695|D750)$/.test(r)) { doc = x; ext = /^0[17]$/.test(G(x, 'COD_SIT')); }
          if (!/^(C190|C320|C390|C490|C590|C690|C790|C850|C890|D190|D300|D390|D410|D590|D690|D696|D730|D760)$/.test(r)) continue;
          const cf = G(x, 'CFOP'), vi = cent(G(x, 'VL_ICMS'));
          if (/^[567]/.test(cf) && cf !== '5605' || cf === '1605') { if (!ext) deb += vi; }
          else if (/^[123]/.test(cf) && cf !== '1605' || cf === '5605') { if (/^(C190|C590|D190|D590|D730)$/.test(r)) cre += vi; }
        }
        dif(l, 'VL_TOT_DEBITOS', deb, 'Soma do ICMS dos documentos de saída'); dif(l, 'VL_TOT_CREDITOS', cre, 'Soma do ICMS dos documentos de entrada');
      }
    }
    for (const [pa, fi, lab] of [['H005', 'H010', 'VL_INV']]) for (let i = 0; i < linhas.length; i++) if (linhas[i].f[0] === pa && !linhas[i].des) { const s = filhosDe(i, fi).reduce((a, x) => a + cent(G(x, 'VL_ITEM')), 0); dif(linhas[i], lab, s, 'Soma dos itens do inventário'); }
  }

  /* 11. obrigatórios do arquivo */
  const existe = r => linhas.some(l => l.f[0] === r);
  const exige = tipo === 'icms' ? ['0005', '0100', 'E100', 'E110', '1010'].concat(z.f[14] === '0' ? ['0002'] : []) : ['0100', '0110', '0140', 'M200', 'M600'];
  for (const r of exige) if (!existe(r)) nota('FALTA', null, r, 'Falta o registro ' + r + ': ' + L[r].t.toLowerCase(), '', '', 0);
  if (tipo === 'contrib' && existe('0140') && !linhas.some(l => l.f[0] === '0140' && (l.f[3] || '').slice(0, 8) === (z.f[8] || '').slice(0, 8))) nota('FALTA', null, '0140', 'Nenhum 0140 com a raiz de CNPJ do registro 0000', z.f[8], '', 0);

  /* 12. blocos e totalizadores */
  {
    const porBloco = {}; let bAnt = '0'; for (const l of linhas) { const b = l.inv ? bAnt : l.f[0] === '9999' ? '$' : l.f[0] === '0000' ? '^' : l.f[0][0]; if (!l.inv && b !== '^') bAnt = b; const g = porBloco[b] || (porBloco[b] = []); if (l.inv && g.length && /990$/.test(g[g.length - 1].f[0])) g.splice(-1, 0, l); else g.push(l); }
    const okB = ligada('BLOCO'), okT = ligada('TOTAL');
    const acha = (b, r) => (porBloco[b] || []).find(l => l.f[0] === r);
    for (const b of R.blocos) {
      const tem = porBloco[b]; if (!tem && !R.obrig.includes(b)) continue;
      const A = b + '001', Z = b + '990', g = porBloco[b] || (porBloco[b] = []);
      const dados = g.some(l => l.f[0] !== A && l.f[0] !== Z);
      let a = acha(b, A); const mov = dados || b === '0' || b === '9' ? '0' : '1';
      if (!a) { nota('BLOCO', null, A, 'Bloco ' + b + ' sem abertura', '', okB ? '|' + A + '|' + mov + '|' : '', okB); if (okB) g.unshift({o:0, f:[A, mov]}); }
      else if (a.f[1] !== mov) { nota('BLOCO', a, 'IND_MOV', 'Bloco ' + b + (dados ? ' tem registros' : ' não tem registros'), a.f[1], okB ? mov : mov + ' (esperado)', okB); if (okB) a.f[1] = mov; }
      if (!acha(b, Z)) { nota('BLOCO', null, Z, 'Bloco ' + b + ' sem encerramento', '', okB ? '|' + Z + '|' : '', okB); if (okB) g.push({o:0, f:[Z, '0']}); }
    }
    if (!porBloco.$) { nota('BLOCO', null, '9999', 'Arquivo sem o registro 9999', '', okB ? '|9999|' : '', okB); if (okB) porBloco.$ = [{o:0, f:['9999', '0']}]; }
    /* confere o que veio no original */
    const errOrig = [];
    const org = {}; for (const r in contOrig) { const b = r[0]; org[b] = (org[b] || 0) + contOrig[r]; }
    const n9900 = new Set();
    for (const b in porBloco) for (const l of porBloco[b]) {
      const r = l.f[0]; if (!l.o || l.inv) continue;
      if (r === '9900') { if (n9900.has(l.f[1])) errOrig.push([l, 'QTD_REG_BLC', 'Registro ' + l.f[1] + ' repetido no 9900', '']); n9900.add(l.f[1]); const q = contOrig[l.f[1]] || 0; if (+l.f[2] !== q) errOrig.push([l, 'QTD_REG_BLC', 'O arquivo tem ' + q + ' registros ' + l.f[1], q]); }
      else if (r === '9999') { if (+l.f[1] !== totalOrig) errOrig.push([l, 'QTD_LIN', 'O arquivo tem ' + totalOrig + ' linhas', totalOrig]); }
      else if (/^[0-9A-Z]990$/.test(r)) { const q = org[r[0]]; if (+l.f[1] !== q) errOrig.push([l, 'QTD_LIN', 'O bloco ' + r[0] + ' tem ' + q + ' linhas', q]); }
    }
    for (const r in contOrig) if (!n9900.has(r) && L[r]) errOrig.push([null, '9900', 'Falta o totalizador do registro ' + r, contOrig[r]]);
    for (const [l, c, m, q] of errOrig) nota('TOTAL', l, c, m, l ? l.f[l.f.length - 1] : '', okT ? 'recalculado' : q + ' (esperado)', okT);
    if (okT) {
      const g = porBloco['9'] || (porBloco['9'] = [{o:0, f:['9001', '0']}, {o:0, f:['9990', '0']}]);
      const ab = g.find(l => l.f[0] === '9001') || {o:0, f:['9001', '0']}, en = g.find(l => l.f[0] === '9990') || {o:0, f:['9990', '0']};
      const cont = {}, regs = []; const ordem = ['^', ...R.blocos];
      for (const b of ordem) if (b !== '9') for (const l of porBloco[b] || []) { if (!cont[l.f[0]]) regs.push(l.f[0]); cont[l.f[0]] = (cont[l.f[0]] || 0) + 1; }
       regs.push('9001', '9900', '9990', '9999'); cont['9001'] = cont['9990'] = cont['9999'] = 1; cont['9900'] = regs.length;
      const velho = new Map(g.filter(l => l.f[0] === '9900').map(l => [l.f[1], l]));
      porBloco['9'] = [ab, ...regs.map(r => { const v = velho.get(r) || {o:0, f:[]}; v.f = ['9900', r, String(cont[r])]; return v; }), en];
      linhas = []; for (const b of [...ordem, '$']) for (const l of porBloco[b] || []) linhas.push(l);
      const nb = {}; for (const b of R.blocos) nb[b] = (porBloco[b] || []).length; nb['0'] += (porBloco['^'] || []).length; nb['9'] += (porBloco.$ || []).length;
      for (const l of linhas) if (/^[0-9A-Z]990$/.test(l.f[0])) l.f[1] = String(nb[l.f[0][0]]);
      linhas[linhas.length - 1].f[1] = String(linhas.length);
    } else { linhas = []; for (const b of ['^', ...R.blocos, '$']) for (const l of porBloco[b] || []) linhas.push(l); }
  }

  /* 13. saída e resumo */
  const texto = linhas.map(l => '|' + l.f.join('|') + '|').join('\r\n') + '\r\n';
  const saida = paraLatin1(texto);
  const res = {erro:0, aviso:0, corrigido:0}; for (const id in ach) { res.erro += ach[id].erro; res.aviso += ach[id].aviso; res.corrigido += ach[id].ok; }
  const blocos = []; for (const b of R.blocos) { const o = {b, n:0}; blocos.push(o); } for (const l of linhas) { const o = blocos.find(x => x.b === l.f[0][0]); if (o) o.n++; }
  const iN = tipo === 'icms' ? 5 : 7;
  let resumo = [];
  if (tipo === 'contrib') { const a = primeiro('M200'), b = primeiro('M600'); if (a) resumo.push(['PIS a recolher', brl(cent(a.f[12]))]); if (b) resumo.push(['Cofins a recolher', brl(cent(b.f[12]))]); }
  else { const a = primeiro('E110'); if (a) { resumo.push(['ICMS a recolher', brl(cent(a.f[12]))]); resumo.push(['Saldo credor', brl(cent(a.f[13]))]); } }
  const nd = linhas.filter(l => /^(C100|D100|C500|A100|D500|D700|C800)$/.test(l.f[0])).length; resumo.push(['Documentos', String(nd).replace(/\B(?=(\d{3})+(?!\d))/g, '.')]);
  return {info: {tipo, nome: R.nome, empresa: z.f[iN], cnpj: z.f[iN + 1], uf: tipo === 'icms' ? z.f[8] : z.f[9], dini, dfin, versao: z.f[1], validador: R.validador, guia: R.guia, linhas: linhas.length, linhasOrig: totalOrig, antiga, resumo, blocos, mapa}, achados: ach, res, saida};
}

/* linhas do arquivo original, para edição manual */
function linhaOriginal(bytes, n) {
  let i = 0, k = 1; if (bytes[0] === 0xEF && bytes[1] === 0xBB) i = 3;
  while (k < n && i < bytes.length) { if (bytes[i] === 10) k++; else if (bytes[i] === 13) { k++; if (bytes[i + 1] === 10) i++; } i++; }
  let j = i; while (j < bytes.length && bytes[j] !== 10 && bytes[j] !== 13) j++;
  const b = bytes.subarray(i, j); try { return new TextDecoder('utf-8', {fatal:true}).decode(b); } catch (e) { return new TextDecoder('latin1').decode(b); }
}

const API = {REGRAS, processar, linhaOriginal};
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  let dados = null, regras = null;
  root.onmessage = ev => {
    const m = ev.data;
    try {
      if (m.regras) regras = m.regras;
      if (m.bytes) dados = new Uint8Array(m.bytes);
      if (m.linha) { root.postMessage({linha: m.linha, texto: linhaOriginal(dados, m.linha)}); return; }
      const r = processar(dados, regras, m.op); root.postMessage({id: m.id, r}, r.saida ? [r.saida.buffer] : []);
    } catch (e) { root.postMessage({id: m.id, erro: String(e && e.message || e)}); }
  };
} else root.MotorSped = API;
})(typeof self !== 'undefined' ? self : globalThis);
