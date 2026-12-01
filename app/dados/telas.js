// Registro dos adaptadores: cada tela devolve o mesmo formato do dados(estado) do mock.
import Caixa from './caixa.js';
import Main from './main.js';
import Teses from './teses.js';
import Ativos from './ativos.js';
import Explorador from './explorador.js';
import Mercados from './mercados.js';
import Metodo from './metodo.js';
import Fronteira from './fronteira.js';
import Alertas from './alertas-tela.js';
import Carteira from './carteira.js';
import Conexoes from './conexoes.js';
import Vinculos from './vinculos.js';
import Acervo from './acervo.js';

export const ADAPTADORES = { Caixa, Main, Teses, Ativos, Explorador, Mercados, Metodo, Fronteira, Alertas, Carteira, Conexoes, Vinculos, Acervo };
