"""Watchlist usata per lo studio.

SVILUPPO: titoli su cui sono state scelte le regole e i parametri.
VERIFICA: titoli mai guardati durante lo sviluppo, usati solo per il controllo finale.
"""

SVILUPPO = "SPY AAPL JPM XOM KO GE INTC BA NKE F ENI.MI ISP.MI SAP.DE CSCO PFE CAT".split()

VERIFICA = (
    "QQQ IWM MSFT NVDA AMZN GOOGL BAC C CVX JNJ MRK PEP PG WMT HD MCD DIS MMM IBM ORCL T VZ "
    "AMD ADBE UNH NFLX TSLA META UCG.MI ENEL.MI STLAM.MI LDO.MI SIE.DE MC.PA ASML.AS"
).split()

TUTTI = SVILUPPO + VERIFICA
