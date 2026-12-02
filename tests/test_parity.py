"""Lo script Pine, eseguito con PineTS, da' gli stessi valori del Python su ogni barra."""

import shutil

import pytest

import check_parity
import synthetic

pytestmark = pytest.mark.skipif(shutil.which("node") is None or not check_parity.installed(),
                                reason="servono Node.js e `npm install` in tests/parity")


@pytest.fixture(scope="module")
def candles(tmp_path_factory):
    stock, index = synthetic.market(seed=7, bars=1500)
    folder = tmp_path_factory.mktemp("candles")
    check_parity.write_candles(stock, index, folder)
    return stock[check_parity.COLUMNS], index[check_parity.COLUMNS], folder


@pytest.mark.parametrize("timeframe", ["1D", "1W"])
def test_pine_matches_python(candles, timeframe):
    stock, index, folder = candles
    diffs, expected = check_parity.differences(stock, index, timeframe, folder)
    assert {title: n for title, n in diffs.items() if n} == {}
    assert (expected["grade"] > 0).sum() > 3          # il confronto riguarda anche barre con segnale
    assert (expected["index_lag"] > 0).any()          # ... e giorni in cui l'indice non ha scambiato
